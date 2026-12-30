; File-to-file application host. Read a single snapshot before executing.
; Keep the input open without write sharing so an output alias cannot erase it.
%define argc       PRIVATE
%define file_len   (PRIVATE+8)
%define count      (PRIVATE+16)
%define report     (PRIVATE+32)
%define in_handle  (PRIVATE+128)
%define out_path   (PRIVATE+136)

pad ENTRY_RVA
entry:
    sub rsp,72
    lea r15,[rel image+BSS_RVA]
    lea r14,[rel image+DATA_RVA]
    lea r13,[r15+ARENA]
    lea r12,[r15+INPUT]
    lea rbx,[r15+OUTPUT]
    call [GetCommandLineW]
    mov rcx,rax
    lea rdx,[r15+argc]
    call [CommandLineToArgvW]
    test rax,rax
    jz usage
    cmp dword [r15+argc],2
    jb usage
    cmp dword [r15+argc],3
    ja usage
    jne .input
    mov rdx,[rax+16]
    mov [r15+out_path],rdx
.input:
    mov rcx,[rax+8]
    mov edx,0x80000000
    mov r8d,1
    xor r9d,r9d
    mov qword [rsp+32],3
    mov qword [rsp+40],128
    mov qword [rsp+48],0
    call [CreateFileW]
    cmp rax,-1
    je input_error
    mov [r15+in_handle],rax
    mov rcx,rax
    lea rdx,[r15+file_len]
    call [GetFileSizeEx]
    test eax,eax
    jz input_error
    cmp qword [r15+file_len],FILE_CAP
    ja input_error
    mov rcx,[r15+in_handle]
    mov rdx,r12
    mov r8d,[r15+file_len]
    lea r9,[r15+count]
    mov qword [rsp+32],0
    call [ReadFile]
    test eax,eax
    jz input_error
    mov eax,[r15+count]
    cmp eax,[r15+file_len]
    jne input_error
    mov [r15+SYSTEM],eax

    ; AXG returns EDX=0 and EAX=byte count, or EDX=error and EAX=location.
%ifdef REPLAY
    call replay
%else
    call graph_entry
%endif
    test edx,edx
    jnz diagnose
    cmp eax,FILE_CAP
    ja output_error
    mov esi,eax
    mov rcx,[r15+out_path]
    test rcx,rcx
    jz success
    mov edx,0x40000000
    xor r8d,r8d
    xor r9d,r9d
    mov qword [rsp+32],2
    mov qword [rsp+40],128
    mov qword [rsp+48],0
    call [CreateFileW]
    cmp rax,-1
    je output_error
    mov rdi,rax
    mov rcx,rax
    mov rdx,rbx
    mov r8d,esi
    lea r9,[r15+count]
    mov qword [rsp+32],0
    call [WriteFile]
    test eax,eax
    jz output_error
    cmp esi,[r15+count]
    jne output_error
    mov rcx,rdi
    call [CloseHandle]
    test eax,eax
    jz output_error
success:
    xor ecx,ecx
    call [ExitProcess]

usage:
    mov edx,1
    jmp host_error
input_error:
    mov edx,2
    jmp host_error
output_error:
    mov edx,3
host_error:
    xor eax,eax
diagnose:
    mov esi,eax
    mov r8d,edx
    lea rdi,[r15+report]
    mov rax,'{"error"'
    stosq
    mov al,':'
    stosb
    mov eax,r8d
    call decimal
    mov eax,',"at'
    stosd
    mov ax,'":'
    stosw
    mov eax,esi
    call decimal
    mov ax,0x0a7d
    stosw
    mov ecx,-12
    call [GetStdHandle]
    mov rcx,rax
    lea rdx,[r15+report]
    sub rdi,rdx
    mov r8d,edi
    lea r9,[r15+count]
    mov qword [rsp+32],0
    call [WriteFile]
    mov ecx,1
    call [ExitProcess]

decimal:
    mov ecx,10
    xor r9d,r9d
.next:
    xor edx,edx
    div ecx
    push rdx
    inc r9d
    test eax,eax
    jnz .next
.emit:
    pop rax
    add al,'0'
    stosb
    dec r9d
    jnz .emit
    ret
