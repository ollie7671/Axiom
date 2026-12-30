; Offline game host. One mode byte, then 1..16384 held-key bytes.
; 0 = top-down BMP, 1 = slots 0..63 per tick, 2 = elapsed time samples.
; Same graph and drawing operations as the player. No audio or presentation.
%define frequency (PRIVATE+224)
%define timeStart (PRIVATE+232)
%define timeEnd   (PRIVATE+240)
replay:
    sub rsp,40
    mov ebp,[r15+SYSTEM]
    dec ebp
    cmp ebp,1
    jb .bad
    cmp ebp,16384
    ja .bad
    cmp byte [r12],2
    ja .bad
    mov dword [r15+SYSTEM],0
    xor esi,esi
    mov rdi,rbx
    cmp byte [r12],2
    jne .tick
    lea rcx,[r15+frequency]
    call [QueryPerformanceFrequency]
    test eax,eax
    jz .bad
    mov rax,'tick,ns'
    stosq
    mov byte [rdi-1],10
.tick:
    movzx eax,byte [r12+rsi+1]
    mov edx,[r15+keys]
    mov [r15+keys],eax
    xor edx,eax
    and eax,edx
    xor edx,eax
    mov [r15+pressed],eax
    mov [r15+released],edx
    cmp byte [r12],2
    je .profile
    call graph_entry
    cmp byte [r12],0
    je .advance
    push rsi
    mov rsi,r15
    mov ecx,32
    rep movsq
    pop rsi
    jmp .advance
.profile:
    lea rcx,[r15+timeStart]
    call [QueryPerformanceCounter]
    call graph_entry
    lea rcx,[r15+timeEnd]
    call [QueryPerformanceCounter]
    mov eax,esi
    call decimal
    mov al,','
    stosb
    mov rax,[r15+timeEnd]
    sub rax,[r15+timeStart]
    mov ecx,1000000000
    mul rcx
    div qword [r15+frequency]
    mov edx,0xffffffff
    cmp rax,rdx
    cmova rax,rdx
    call decimal
    mov al,10
    stosb
.advance:
    inc dword [r15+SYSTEM]
    inc esi
    cmp esi,ebp
    jb .tick
    cmp byte [r12],0
    jne .done
    lea rsi,[bmp_header]
    mov ecx,54
    rep movsb
    lea rsi,[r15+SCREEN]
    mov ecx,WIDTH*HEIGHT/2
    rep movsq
.done:
    sub rdi,rbx
    mov eax,edi
    xor edx,edx
    add rsp,40
    ret
.bad:
    xor eax,eax
    mov edx,5
    add rsp,40
    ret

bmp_header:
    db 'BM'
    dd 54+WIDTH*HEIGHT*4,0,54,40,WIDTH,-HEIGHT
    dw 1,32
    dd 0,WIDTH*HEIGHT*4,0,0,0,0
