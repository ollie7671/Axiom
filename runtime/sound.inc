; sfx(startHz, endHz, milliseconds, volumePercent)
; Short monophonic triangle sweeps with a linear amplitude envelope.
; PlaySoundW is asynchronous. Alternate two buffers so the active sample
; stays untouched while the next one is synthesized. Failure is nonfatal.
sfx:
    cmp ecx,6000
    ja .skip
    cmp edx,6000
    ja .skip
    dec r8d
    cmp r8d,499
    ja .skip
    inc r8d
    test r9d,r9d
    jz .skip
    cmp r9d,100
    ja .skip
    push rbx
    push rsi
    push rdi
    push rbp
    push r12
    sub rsp,32
    xor dword [r15+PRIVATE+220],8192
    mov eax,[r15+PRIVATE+220]
    lea rbx,[r15+PRIVATE+4096+rax]
    mov rdi,rbx
    shl r8d,4                         ; 16 samples per ms
    mov ebp,r8d
    imul r10d,ecx,268435              ; Hz to Q32 turns/sample
    imul eax,edx,268435
    sub eax,r10d
    cdq
    idiv r8d
    mov r11d,eax                      ; linear change of phase increment
    lea rsi,[wave_header]
    mov ecx,44
    rep movsb
    lea eax,[rbp+36]
    mov [rbx+4],eax
    mov [rbx+40],ebp
    imul r12d,ebp,100
    xor esi,esi
.sample:
    add esi,r10d
    add r10d,r11d
    mov eax,esi
    shr eax,23
    sub eax,256
    cdq
    xor eax,edx
    sub eax,edx
    sub eax,128
    imul eax,r9d
    imul eax,ebp
    cdq
    idiv r12d
    add eax,128
    stosb
    dec ebp
    jnz .sample
    mov rcx,rbx
    xor edx,edx
    mov r8d,7
    call [PlaySoundW]
    add rsp,32
    pop r12
    pop rbp
    pop rdi
    pop rsi
    pop rbx
.skip:
    ret
wave_header:
    db "RIFF"
    dd 0
    db "WAVEfmt "
    dd 16
    dw 1,1
    dd 16000,16000
    dw 1,8
    db "data"
    dd 0
