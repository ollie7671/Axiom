; Trusted stage zero only. Execute the embedded compiler graph, never a
; user-supplied graph. The compiler sees its input file through in8/in32.
; The seed doesn't understand PE construction, validation or code generation.
%include "compiler/ops.inc"
    lea rsi,[r14+16]
    mov eax,[r14+8]
    shl eax,4
    lea r14,[rsi+rax]
    mov edi,1
    lea rbp,[r15+PRIVATE+256]
.next:
    cmp rsi,r14
    jae .empty
    movzx r8d,word [rsi]
    movzx ecx,word [rsi+2]
    movzx edx,word [rsi+4]
    movzx r9d,word [rsi+6]
    mov eax,[r15+VALUES+rcx*4]
    mov edx,[r15+VALUES+rdx*4]
    mov r9d,[r15+VALUES+r9*4]
    mov ecx,[rsi+12]
%macro dispatch 1
    cmp r8d,K_ %+ %1
    je .op_ %+ %1
%endmacro
%macro list_ops 1-*
    %rep %0
        dispatch %1
        %rotate 1
    %endrep
%endmacro
    list_ops const,get,set,sys,add,sub,mul,div,mod,and,or,xor,shl,shr,sar,eq,ne,lt,ult,min,max,select
    list_ops data8,data32,load8,load32,store8,store32,if,end,loop,again,in8,in32,out8,out32,finish,error
    mov edx,4
    mov eax,edi
    ret
.op_const:
    mov eax,ecx
    jmp .save
.op_get:
    mov eax,[r15+rcx*4]
    jmp .save
.op_set:
    mov [r15+rcx*4],eax
    jmp .advance
.op_sys:
    mov eax,[r15+SYSTEM+rcx*4]
    jmp .save
.op_add:
    add eax,edx
    jmp .save
.op_sub:
    sub eax,edx
    jmp .save
.op_mul:
    imul eax,edx
    jmp .save
.op_mod:
.op_div:
    mov ecx,edx
    test ecx,ecx
    jz .zero
    xor edx,edx
    div ecx
    cmp r8d,K_mod
    cmove eax,edx
    jmp .save
.zero:
    xor eax,eax
    jmp .save
.op_and:
    and eax,edx
    jmp .save
.op_or:
    or eax,edx
    jmp .save
.op_xor:
    xor eax,edx
    jmp .save
.op_shl:
    mov ecx,edx
    shl eax,cl
    jmp .save
.op_shr:
    mov ecx,edx
    shr eax,cl
    jmp .save
.op_sar:
    mov ecx,edx
    sar eax,cl
    jmp .save
.op_eq:
    cmp eax,edx
    sete al
    jmp .bool
.op_ne:
    cmp eax,edx
    setne al
    jmp .bool
.op_lt:
    cmp eax,edx
    setl al
    jmp .bool
.op_ult:
    cmp eax,edx
    setb al
.bool:
    movzx eax,al
    jmp .save
.op_min:
    cmp eax,edx
    cmovg eax,edx
    jmp .save
.op_max:
    cmp eax,edx
    cmovl eax,edx
    jmp .save
.op_select:
    test eax,eax
    mov eax,edx
    cmovz eax,r9d
    jmp .save
.op_data8:
    and eax,DATA_CAP-1
    movzx eax,byte [r14+rax]
    jmp .save
.op_data32:
    and eax,DATA_CAP-1
    mov eax,[r14+rax]
    jmp .save
.op_load8:
    and eax,ARENA_CAP-1
    movzx eax,byte [r13+rax]
    jmp .save
.op_load32:
    and eax,ARENA_CAP-1
    mov eax,[r13+rax]
    jmp .save
.op_store8:
    and eax,ARENA_CAP-1
    mov [r13+rax],dl
    jmp .advance
.op_store32:
    and eax,ARENA_CAP-1
    mov [r13+rax],edx
    jmp .advance
.op_if:
    test eax,eax
    jnz .advance
    mov ecx,1
.skip:
    add rsi,16
    inc edi
    cmp word [rsi],K_if
    jne .maybe_end
    inc ecx
.maybe_end:
    cmp word [rsi],K_end
    jne .skip
    dec ecx
    jnz .skip
.op_end:
    jmp .advance
.op_loop:
    mov [rbp],rsi
    mov [rbp+8],edi
    add rbp,16
    jmp .advance
.op_again:
    test eax,eax
    jz .pop
    mov rsi,[rbp-16]
    mov edi,[rbp-8]
    jmp .advance
.pop:
    sub rbp,16
    jmp .advance
.op_in8:
    and eax,FILE_CAP-1
    movzx eax,byte [r12+rax]
    jmp .save
.op_in32:
    and eax,FILE_CAP-1
    mov eax,[r12+rax]
    jmp .save
.op_out8:
    and eax,FILE_CAP-1
    mov [rbx+rax],dl
    jmp .advance
.op_out32:
    and eax,FILE_CAP-1
    mov [rbx+rax],edx
    jmp .advance
.op_error:
    xchg eax,edx
    ret
.empty:
    xor eax,eax
.op_finish:
    xor edx,edx
    ret
.save:
    mov [r15+VALUES+rdi*4],eax
.advance:
    inc edi
    add rsi,16
    jmp .next
