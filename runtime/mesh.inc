; AXG1 flat-shaded 3D pipeline. Camera space is +X right, +Y up, +Z forward.
; Surface colours are supplied per triangle. The integer graph ABI is unchanged.
; Internal coordinates, matrix columns and inverse depth use IEEE-754 floats.
%define VIEW       (PRIVATE+0x6000)   ; beyond both WinMM sound buffers
%define EYE        0
%define LENS       16
%define CENTER     32
%define MIST       48
%define FADE_IN    64
%define FADE_OUT   68
%define ANGLES     80
%define BASIS      112
%define OBJECT     160
%define MIX        176
%define COLOUR     192
%define CORNERS    208
%define POLYGON    272
%define COUNT      336
%define LEFT       352
%define RIGHT      368
%define LEFT_STEP  384
%define RIGHT_STEP 400
%define SLOT       416
%define CACHE      (PROJECTED - VERTICES)

align 16, db 0
unit_vectors:
    dd 1.0,0.0,0.0,0.0
    dd 0.0,1.0,0.0,0.0
    dd 0.0,0.0,1.0,0.0
screen_extent: dd 480.0,270.0,0.0,0.0
radians: dq 0.017453292519943295
percent: dd 0.01
z_min:   dd 8.0
one:     dd 1.0
half_px: dd 0.5
x_max:   dd 480.0
y_max:   dd 270.0

; camera x y z focalPixels horizonY
camera:
    mov [r15+VIEW+EYE],ecx
    mov [r15+VIEW+EYE+4],edx
    mov [r15+VIEW+EYE+8],r8d
    cvtdq2ps xmm0,[r15+VIEW+EYE]
    movaps [r15+VIEW+EYE],xmm0
    mov eax,1
    cmp r9d,eax
    cmovl r9d,eax
    mov eax,4096
    cmp r9d,eax
    cmovg r9d,eax
    cvtsi2ss xmm0,r9d
    movss [r15+VIEW+LENS],xmm0
    xorps xmm1,xmm1
    subss xmm1,xmm0
    movss [r15+VIEW+LENS+4],xmm1
    mov dword [r15+VIEW+LENS+8],0x3f800000
    mov dword [r15+VIEW+CENTER],0x43700000    ; 240.0
    cvtsi2ss xmm0,r10d
    movss [r15+VIEW+CENTER+4],xmm0
    mov qword [r15+VIEW+FADE_IN],0
    push rdi
    lea rdi,[r15+DEPTH]
    xor eax,eax
    mov ecx,WIDTH*HEIGHT/2
    rep stosq
    pop rdi
    movaps xmm0,[unit_vectors]
    movaps xmm1,[unit_vectors+16]
    movaps xmm2,[unit_vectors+32]
    movaps [r15+VIEW+BASIS],xmm0
    movaps [r15+VIEW+BASIS+16],xmm1
    movaps [r15+VIEW+BASIS+32],xmm2
    ret

; Unpack a colour into four float channels.
%macro unpack_colour 1
    movd xmm0,%1
    pxor xmm1,xmm1
    punpcklbw xmm0,xmm1
    punpcklwd xmm0,xmm1
    cvtdq2ps xmm0,xmm0
%endmacro

; fog colour start end. A non-increasing range disables distance fog.
fog:
    unpack_colour ecx
    movaps [r15+VIEW+MIST],xmm0
    cvtsi2ss xmm0,edx
    movss [r15+VIEW+FADE_IN],xmm0
    cvtsi2ss xmm0,r8d
    movss [r15+VIEW+FADE_OUT],xmm0
    ret

; rotate yaw pitch roll (degrees). Rotate the unit basis once per instance.
%macro sincos 2
    mov [r15+VIEW+SLOT],%1
    fild dword [r15+VIEW+SLOT]
    fmul qword [radians]
    fsincos
    fstp dword [r15+VIEW+ANGLES+%2]
    fstp dword [r15+VIEW+ANGLES+%2+4]
%endmacro
%macro turn 3
    ; a' = c*a - s*b, b' = s*a + c*b
    movaps xmm3,%1
    movaps xmm4,%2
    mulss %1,[r15+VIEW+ANGLES+%3]
    mulss %2,[r15+VIEW+ANGLES+%3]
    mulss xmm3,[r15+VIEW+ANGLES+%3+4]
    mulss xmm4,[r15+VIEW+ANGLES+%3+4]
    subss %1,xmm4
    addss %2,xmm3
%endmacro
rotate:
    sincos ecx,0
    sincos edx,8
    sincos r8d,16
    lea rax,[unit_vectors]
    xor ecx,ecx
.column:
    movss xmm0,[rax+rcx]
    movss xmm1,[rax+rcx+4]
    movss xmm2,[rax+rcx+8]
    turn xmm0,xmm1,16                ; roll
    turn xmm2,xmm1,8                 ; pitch, positive lifts the nose
    turn xmm2,xmm0,0                 ; yaw, positive turns right
    movss [r15+VIEW+BASIS+rcx],xmm0
    movss [r15+VIEW+BASIS+rcx+4],xmm1
    movss [r15+VIEW+BASIS+rcx+8],xmm2
    add ecx,16
    cmp ecx,48
    jne .column
    ret

; Project xmm0 at the current focal length and cache (x, y, 1/z).
%macro project 1
    movaps xmm1,xmm0
    shufps xmm1,xmm1,0xaa
    movss xmm2,[one]
    divss xmm2,xmm1
    shufps xmm2,xmm2,0
    mulps xmm0,[rbp+LENS]
    mulps xmm0,xmm2
    addps xmm0,[rbp+CENTER]
    movaps [%1],xmm0
    movss [%1+8],xmm2
%endmacro

; mesh offset x y z scalePercent
; Payload: u32 vertex/triangle counts, signed XYZ triples, u32 i,j,k,RGB.
mesh:
    cmp ecx,DATA_CAP-8
    ja .skip
    test r10d,r10d
    jle .skip
    cmp r10d,4096
    ja .skip
    mov ecx,ecx
    lea r11,[r14+rcx]
    mov eax,[r11]
    cmp eax,3
    jb .skip
    cmp eax,4096
    ja .skip
    imul eax,eax,12
    add ecx,eax
    mov eax,[r11+4]
    test eax,eax
    jz .skip
    cmp eax,8192
    ja .skip
    shl eax,4
    add ecx,eax
    cmp ecx,DATA_CAP-8
    ja .skip
    push rbx
    push rsi
    push rdi
    push rbp
    push r12
    sub rsp,32
    lea rbp,[r15+VIEW]
    mov [rbp+OBJECT],edx
    mov [rbp+OBJECT+4],r8d
    mov [rbp+OBJECT+8],r9d
    cvtdq2ps xmm3,[rbp+OBJECT]
    subps xmm3,[rbp+EYE]
    movaps [rbp+OBJECT],xmm3
    movss xmm0,[rbp+FADE_OUT]
    subss xmm0,[rbp+FADE_IN]
    xorps xmm1,xmm1
    movss xmm2,[one]
    comiss xmm0,xmm1
    jbe .opaque
    movss xmm4,[rbp+FADE_OUT]
    subss xmm4,[rbp+OBJECT+8]
    comiss xmm4,xmm1
    jbe .done
    divss xmm4,xmm0
    minss xmm2,xmm4
.opaque:
    shufps xmm2,xmm2,0
    movaps [rbp+MIX],xmm2
    cvtsi2ss xmm4,r10d
    mulss xmm4,[percent]
    shufps xmm4,xmm4,0
    mov edi,[r11]
    mov esi,[r11+4]
    lea rbx,[r11+8]
    lea r12,[r15+VERTICES]
    mov ecx,edi
    mov rax,r12
    movss xmm5,[z_min]
.vertex:
    ; Last unaligned 16-byte read may include the first index, never past
    ; the checked face table. Only the three coordinate lanes are used.
    movdqu xmm0,[rbx]
    cvtdq2ps xmm0,xmm0
    movaps xmm1,xmm0
    movaps xmm2,xmm0
    shufps xmm0,xmm0,0
    shufps xmm1,xmm1,0x55
    shufps xmm2,xmm2,0xaa
    mulps xmm0,[rbp+BASIS]
    mulps xmm1,[rbp+BASIS+16]
    mulps xmm2,[rbp+BASIS+32]
    addps xmm0,xmm1
    addps xmm0,xmm2
    mulps xmm0,xmm4
    addps xmm0,xmm3
    movaps [rax],xmm0
    movss xmm1,[rax+8]
    comiss xmm1,xmm5
    jb .behind

    ; Project shared vertices once. Store a viewport outcode in the
    ; spare lane so triangles outside a common plane cost no scanlines.
    project rax+CACHE
    xorps xmm1,xmm1
    movaps xmm2,xmm0
    cmpltps xmm2,xmm1
    movmskps r8d,xmm2
    movaps xmm1,[screen_extent]
    cmpleps xmm1,xmm0
    movmskps r9d,xmm1
    and r8d,3
    and r9d,3
    lea r9d,[r8+r9*4]
    jmp .cache
.behind:
    mov r9d,16
.cache:
    ; The low mask bits ride in the mantissa of a normal float. This
    ; keeps the unused fourth lane out of slow denormal arithmetic.
    or r9d,0x3f800000
    mov [rax+CACHE+12],r9d
    add rax,16
    add rbx,12
    dec ecx
    jnz .vertex
.face:
    mov eax,[rbx]
    mov edx,[rbx+4]
    mov ecx,[rbx+8]
    cmp eax,edi
    jae .next
    cmp edx,edi
    jae .next
    cmp ecx,edi
    jae .next
    shl eax,4
    shl edx,4
    shl ecx,4
    mov r8d,[r12+rax+CACHE+12]
    mov r9d,[r12+rdx+CACHE+12]
    mov r10d,r8d
    and r10d,r9d
    and r10d,[r12+rcx+CACHE+12]
    test r10b,31
    jnz .next

    unpack_colour dword [rbx+12]
    subps xmm0,[rbp+MIST]
    mulps xmm0,[rbp+MIX]
    addps xmm0,[rbp+MIST]
    cvtps2dq xmm0,xmm0
    packssdw xmm0,xmm0
    packuswb xmm0,xmm0
    movd [rbp+COLOUR],xmm0

    or r8d,r9d
    or r8d,[r12+rcx+CACHE+12]
    test r8b,16
    jnz .clip
    lea r10,[r12+rax+CACHE]
    lea r8,[r12+rdx+CACHE]
    lea r11,[r12+rcx+CACHE]
    call fill_triangle
    jmp .next
.clip:
    movaps xmm0,[r12+rax]
    movaps xmm1,[r12+rdx]
    movaps xmm2,[r12+rcx]
    movaps [rbp+CORNERS],xmm0
    movaps [rbp+CORNERS+16],xmm1
    movaps [rbp+CORNERS+32],xmm2
    movaps [rbp+CORNERS+48],xmm0

    ; Clip each triangle against the near plane in camera space. Emitting
    ; the inside vertex and crossing point of each edge gives up to a quad.
    xor ecx,ecx
    xor edx,edx
    movss xmm5,[z_min]
.edge:
    movaps xmm0,[rbp+CORNERS+rcx]
    movss xmm1,[rbp+CORNERS+rcx+8]
    movss xmm2,[rbp+CORNERS+rcx+24]
    comiss xmm1,xmm5
    jb .outside
    movaps [rbp+POLYGON+rdx],xmm0
    add edx,16
    comiss xmm2,xmm5
    jae .continue
    jmp .intersect
.outside:
    comiss xmm2,xmm5
    jb .continue
.intersect:
    subss xmm2,xmm1
    movss xmm3,xmm5
    subss xmm3,xmm1
    divss xmm3,xmm2
    shufps xmm3,xmm3,0
    movaps xmm4,[rbp+CORNERS+rcx+16]
    subps xmm4,xmm0
    mulps xmm4,xmm3
    addps xmm4,xmm0
    movaps [rbp+POLYGON+rdx],xmm4
    movss [rbp+POLYGON+rdx+8],xmm5
    add edx,16
.continue:
    add ecx,16
    cmp ecx,48
    jb .edge
    cmp edx,48
    jb .next

    ; Project into pixel coordinates. Interpolate 1/z across triangles.
    mov [rbp+COUNT],edx
    xor ecx,ecx
.project:
    movaps xmm0,[rbp+POLYGON+rcx]
    project rbp+POLYGON+rcx
    add ecx,16
    cmp ecx,edx
    jb .project
    lea r10,[rbp+POLYGON]
    lea r8,[r10+16]
    lea r11,[r10+32]
    call fill_triangle
    cmp dword [rbp+COUNT],64
    jne .next
    lea r10,[rbp+POLYGON]
    lea r8,[r10+32]
    lea r11,[r10+48]
    call fill_triangle
.next:
    add rbx,16
    dec esi
    jnz .face
.done:
    add rsp,32
    pop r12
    pop rbp
    pop rdi
    pop rsi
    pop rbx
.skip:
    ret

%macro order_by_y 2
    movss xmm0,[%1+4]
    comiss xmm0,[%2+4]
    jbe %%sorted
    xchg %1,%2
%%sorted:
%endmacro
%macro pixel_bound 3
    xorps xmm4,xmm4
    maxss %1,xmm4
    minss %1,[%2]
    addss %1,[half_px]
    cvttss2si %3,%1
%endmacro
%macro setup_edge 4
    ; Evaluate x and inverse z at the centre of the first visible row.
    movaps xmm0,[%2]
    subps xmm0,[%1]
    movss xmm1,[%2+4]
    subss xmm1,[%1+4]
    shufps xmm1,xmm1,0
    divps xmm0,xmm1
    movaps [rbp+%4],xmm0
    movss xmm1,xmm5
    subss xmm1,[%1+4]
    shufps xmm1,xmm1,0
    mulps xmm0,xmm1
    addps xmm0,[%1]
    movaps [rbp+%3],xmm0
%endmacro
fill_triangle:
    order_by_y r10,r8
    order_by_y r8,r11
    order_by_y r10,r8
    ; Two halves share the long top-to-bottom edge r10..r11.
    sub rsp,40
    mov [rsp+32],r8
    mov [rsp+24],r10
    mov [rsp+16],r11
    mov r9,r8
    mov r8,r10
    call .half
    mov r8,[rsp+32]
    mov r10,[rsp+24]
    mov r11,[rsp+16]
    mov r9,r11
    add rsp,40
.half:
    movss xmm0,[r8+4]
    pixel_bound xmm0,y_max,eax
    movss xmm0,[r9+4]
    pixel_bound xmm0,y_max,edx
    sub edx,eax
    jle .out
    cvtsi2ss xmm5,eax
    addss xmm5,[half_px]
    setup_edge r10,r11,LEFT,LEFT_STEP
    setup_edge r8,r9,RIGHT,RIGHT_STEP
    imul r11d,eax,WIDTH
    mov r10d,edx
    mov r9d,[rbp+COLOUR]
.row:
    movaps xmm0,[rbp+LEFT]
    movaps xmm1,[rbp+RIGHT]
    comiss xmm0,xmm1
    jbe .ordered
    movaps xmm2,xmm0
    movaps xmm0,xmm1
    movaps xmm1,xmm2
.ordered:
    movss xmm2,xmm0
    movss xmm3,xmm1
    pixel_bound xmm2,x_max,eax
    pixel_bound xmm3,x_max,edx
    cmp eax,edx
    jae .next
    subps xmm1,xmm0
    movaps xmm2,xmm1
    shufps xmm2,xmm2,0xaa
    divss xmm2,xmm1                 ; change of inverse z per pixel
    cvtsi2ss xmm3,eax
    addss xmm3,[half_px]
    subss xmm3,xmm0
    mulss xmm3,xmm2
    shufps xmm0,xmm0,0xaa
    addss xmm3,xmm0
    add eax,r11d
    add edx,r11d
.pixel:
    comiss xmm3,[r15+DEPTH+rax*4]
    jbe .hidden
    movss [r15+DEPTH+rax*4],xmm3
    mov [r15+SCREEN+rax*4],r9d
.hidden:
    addss xmm3,xmm2
    inc eax
    cmp eax,edx
    jb .pixel
.next:
    movaps xmm0,[rbp+LEFT]
    movaps xmm1,[rbp+RIGHT]
    addps xmm0,[rbp+LEFT_STEP]
    addps xmm1,[rbp+RIGHT_STEP]
    movaps [rbp+LEFT],xmm0
    movaps [rbp+RIGHT],xmm1
    add r11d,WIDTH
    dec r10d
    jnz .row
.out:
    ret
