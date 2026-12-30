clear:
    push rdi
    lea rdi,[r15+SCREEN]
    mov eax,ecx
    mov ecx,WIDTH*HEIGHT
    rep stosd
    pop rdi
    ret

; Clip signed 32-bit geometry in 64 bits before forming any pixel address.
rectangle:
    test r8d,r8d
    jle .skip
    test r9d,r9d
    jle .skip
    movsxd rcx,ecx
    movsxd rdx,edx
    movsxd r8,r8d
    movsxd r9,r9d
    add r8,rcx
    add r9,rdx
    mov eax,WIDTH
    cmp r8,rax
    cmovg r8,rax
    mov eax,HEIGHT
    cmp r9,rax
    cmovg r9,rax
    xor eax,eax
    test rcx,rcx
    cmovs rcx,rax
    test rdx,rdx
    cmovs rdx,rax
    sub r8,rcx
    jle .skip
    sub r9,rdx
    jle .skip
    push rdi
    imul edx,edx,WIDTH
    add edx,ecx
    lea rdi,[r15+SCREEN+rdx*4]
    mov eax,r10d
.row:
    mov r11,rdi
    mov ecx,r8d
    rep stosd
    lea rdi,[r11+WIDTH*4]
    dec r9d
    jnz .row
    pop rdi
.skip:
    ret

; Save nonvolatile locals across internal calls. R12 is free in game mode.
%macro begin_draw 0
    push rbx
    push rsi
    push rdi
    push rbp
    push r12
    sub rsp,64
    mov esi,ecx
    mov edi,edx
    mov ebp,r8d
%endmacro
%macro end_draw 0
    add rsp,64
    pop r12
    pop rbp
    pop rdi
    pop rsi
    pop rbx
    ret
%endmacro

; Packed palette sprite. u8 width, height, 15 BGRX colours, then one
; palette index per pixel. Index 0 is transparent. Scale is 1..8.
sprite:
    begin_draw
    dec r8d
    cmp r8d,7
    ja .out
    cmp r9d,DATA_CAP-62
    ja .out
    mov r9d,r9d
    lea rbx,[r14+r9]
    movzx eax,byte [rbx]
    movzx edx,byte [rbx+1]
    mov [rsp+32],eax
    mov [rsp+36],edx
    imul eax,edx
    test eax,eax
    jz .out
    add eax,r9d
    cmp eax,DATA_CAP-62
    ja .out
    lea r12,[rbx+62]
.nextrow:
    mov dword [rsp+40],0
.pixel:
    movzx eax,byte [r12]
    inc r12
    and eax,15
    jz .blank
    mov r10d,[rbx+rax*4-2]
    mov ecx,[rsp+40]
    imul ecx,ebp
    add ecx,esi
    mov edx,edi
    mov r8d,ebp
    mov r9d,ebp
    call rectangle
.blank:
    inc dword [rsp+40]
    mov eax,[rsp+40]
    cmp eax,[rsp+32]
    jb .pixel
    add edi,ebp
    dec dword [rsp+36]
    jnz .nextrow
.out:
    end_draw

; x, y, scale, colour, data offset (text) or unsigned value (number).
number:
    lea r11,[r15+digits+10]
    mov byte [r11],0
    mov eax,r10d
    mov r10d,10
    push rdx
.more:
    xor edx,edx
    div r10d
    add dl,'0'
    dec r11
    mov [r11],dl
    test eax,eax
    jnz .more
    pop rdx
    jmp print_string
text:
    cmp r10d,DATA_CAP
    jae skip_text
    mov r10d,r10d
    lea r11,[r14+r10]
print_string:
    begin_draw
    mov r12,r11
    mov [rsp+32],r9d
    mov dword [rsp+36],80
    dec r8d
    cmp r8d,15
    ja .out
.next:
    movzx eax,byte [r12]
    inc r12
    test eax,eax
    jz .out
    sub eax,32
    cmp eax,58
    ja .advance
    lea rbx,[font]
    lea rbx,[rbx+rax*8]
    mov dword [rsp+40],0
.row:
    mov eax,[rsp+40]
    movzx eax,byte [rbx+rax]
    mov [rsp+44],eax
    mov dword [rsp+48],0
.col:
    test dword [rsp+44],16
    jz .empty
    mov ecx,[rsp+48]
    imul ecx,ebp
    add ecx,esi
    mov edx,[rsp+40]
    imul edx,ebp
    add edx,edi
    mov r8d,ebp
    mov r9d,ebp
    mov r10d,[rsp+32]
    call rectangle
.empty:
    shl dword [rsp+44],1
    inc dword [rsp+48]
    cmp dword [rsp+48],5
    jb .col
    inc dword [rsp+40]
    cmp dword [rsp+40],7
    jb .row
.advance:
    lea eax,[rbp*2]
    lea esi,[rsi+rax*2]
    add esi,eax
    dec dword [rsp+36]
    jnz .next
.out:
    end_draw
skip_text:
    ret
%include "runtime/font.inc"
