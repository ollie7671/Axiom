%define winclass PRIVATE
%define window   (PRIVATE+80)
%define msg      (PRIVATE+88)
%define area     (PRIVATE+144)
%define freq     (PRIVATE+160)
%define now      (PRIVATE+168)
%define previous (PRIVATE+176)
%define debt     (PRIVATE+184)
%define quit     (PRIVATE+212)
%define fpsEpoch (PRIVATE+224)
%define frames   (PRIVATE+232)
%define sample   (PRIVATE+240)
%define fps      (SYSTEM+16)
%define style    0x00cf0000

pad ENTRY_RVA
entry:
    sub rsp,120
    lea r15,[rel image+BSS_RVA]
    lea r14,[rel image+DATA_RVA]
    lea r13,[r15+ARENA]
    call [SetProcessDPIAware]
    xor ecx,ecx
    call [GetModuleHandleW]
    mov [r15+winclass+24],rax
    mov dword [r15+winclass],80
    mov dword [r15+winclass+4],0x23  ; CS_OWNDC | VREDRAW | HREDRAW
    lea rax,[window_proc]
    mov [r15+winclass+8],rax
    lea rax,[class_name]
    mov [r15+winclass+64],rax
    xor ecx,ecx
    mov edx,32512
    call [LoadCursorW]
    mov [r15+winclass+40],rax
    lea rcx,[r15+winclass]
    call [RegisterClassExW]
    test ax,ax
    jz .failed

    xor ecx,ecx
    call [GetSystemMetrics]
    mov ebx,eax
    mov ecx,1
    call [GetSystemMetrics]
    mov ebp,eax
    mov edi,3
.scale:
    imul eax,edi,WIDTH
    imul edx,edi,HEIGHT
    cmp edi,1
    je .size
    lea ecx,[rax+32]
    cmp ecx,ebx
    jg .smaller
    lea ecx,[rdx+100]
    cmp ecx,ebp
    jle .size
.smaller:
    dec edi
    jmp .scale
.size:
    mov [r15+area+8],eax
    mov [r15+area+12],edx
    lea rcx,[r15+area]
    mov edx,style
    xor r8d,r8d
    call [AdjustWindowRect]
    mov eax,[r15+area+8]
    sub eax,[r15+area]
    mov edx,[r15+area+12]
    sub edx,[r15+area+4]
    sub ebx,eax
    sar ebx,1
    sub ebp,edx
    sar ebp,1
    mov [rsp+32],rbx
    mov [rsp+40],rbp
    mov [rsp+48],rax
    mov [rsp+56],rdx
    mov qword [rsp+64],0
    mov qword [rsp+72],0
    mov rax,[r15+winclass+24]
    mov [rsp+80],rax
    mov qword [rsp+88],0
    xor ecx,ecx
    lea rdx,[class_name]
    lea r8,[caption]
    mov r9d,style | 0x10000000
    call [CreateWindowExW]
    test rax,rax
    jz .failed
    mov [r15+window],rax
    mov ecx,1
    call [timeBeginPeriod]
    lea rcx,[r15+freq]
    call [QueryPerformanceFrequency]
    lea rcx,[r15+previous]
    call [QueryPerformanceCounter]
    mov rax,[r15+freq]
    mov [r15+debt],rax
.pump:
    cmp dword [r15+quit],0
    jne .exit
    lea rcx,[r15+msg]
    xor edx,edx
    xor r8d,r8d
    xor r9d,r9d
    mov qword [rsp+32],1
    call [PeekMessageW]
    test eax,eax
    jz .time
    cmp dword [r15+msg+8],0x12
    je .exit
    lea rcx,[r15+msg]
    call [TranslateMessage]
    lea rcx,[r15+msg]
    call [DispatchMessageW]
    jmp .pump
.time:
    lea rcx,[r15+now]
    call [QueryPerformanceCounter]
    mov rax,[r15+now]
    mov rdx,rax
    sub rax,[r15+previous]
    mov [r15+previous],rdx
    imul rax,rax,60
    add rax,[r15+debt]
    mov rcx,[r15+freq]
    lea rdx,[rcx*4]
    cmp rax,rdx
    cmova rax,rdx
    mov [r15+debt],rax
    cmp rax,rcx
    jae .active
    mov ecx,1
    call [Sleep]
    jmp .pump
.active:
    call [GetForegroundWindow]
    cmp rax,[r15+window]
    je .input
    mov qword [r15+debt],0
    call present
    call reset_meter
    mov ecx,45
    call [Sleep]
    lea rcx,[r15+previous]
    call [QueryPerformanceCounter]
    jmp .pump
.input:
    mov ecx,27
    call [GetAsyncKeyState]
    test ax,ax
    js .exit
    xor ebx,ebx
    lea rsi,[bindings]
.poll:
    movzx ecx,byte [rsi]
    call [GetAsyncKeyState]
    test ax,ax
    jns .up
    or bl,[rsi+1]
.up:
    add rsi,2
    cmp byte [rsi],0
    jne .poll
    mov eax,ebx
    xor eax,[r15+keys]
    mov edx,eax
    and eax,ebx
    and edx,[r15+keys]
    mov [r15+keys],ebx
    mov [r15+pressed],eax
    mov [r15+released],edx
.tick:
    call graph_entry
    inc dword [r15+SYSTEM]
    mov qword [r15+pressed],0
    mov rax,[r15+freq]
    sub [r15+debt],rax
    cmp [r15+debt],rax
    jae .tick
    call present
    test eax,eax
    jz .pump
    call count_present
    jmp .pump
.exit:
    mov ecx,1
    call [timeEndPeriod]
    xor ecx,ecx
    call [ExitProcess]
.failed:
    mov ecx,1
    call [ExitProcess]

window_proc:
    cmp edx,0x14                    ; WM_ERASEBKGND
    je .paint
    cmp edx,0x02                    ; WM_DESTROY
    jne .default
    mov dword [rel image+BSS_RVA+quit],1
    xor eax,eax
    ret
.paint:
    mov eax,1
    ret
.default:
    jmp [DefWindowProcW]

; The meter samples successful foreground presentations, not logic ticks.
; A stalled frame counts once even if four simulation ticks ran before it.
reset_meter:
    mov qword [r15+fpsEpoch],0
    mov qword [r15+frames],0
    mov dword [r15+fps],0
    ret

count_present:
    sub rsp,40
    lea rcx,[r15+sample]
    call [QueryPerformanceCounter]
    mov r8,[r15+sample]
    mov rcx,[r15+fpsEpoch]
    test rcx,rcx
    jz .begin
    inc qword [r15+frames]
    mov r9,r8
    sub r9,rcx
    lea rcx,[r9+r9]
    cmp rcx,[r15+freq]               ; half-second sample window
    jb .done
    mov rax,[r15+frames]
    imul rax,[r15+freq]
    mov rcx,r9
    shr rcx,1
    add rax,rcx                      ; round to nearest integer
    xor edx,edx
    div r9
    mov [r15+fps],eax
.begin:
    mov [r15+fpsEpoch],r8
    mov qword [r15+frames],0
.done:
    add rsp,40
    ret

; Full client drawing, centred with black bars. EAX reports blit success.
present:
    sub rsp,120
    mov dword [rsp+104],0
    mov rcx,[r15+window]
    lea rdx,[r15+area]
    call [GetClientRect]
    mov esi,[r15+area+8]
    mov edi,[r15+area+12]
    test esi,esi
    jle .return
    test edi,edi
    jle .return
    mov rcx,[r15+window]
    call [GetDC]
    test rax,rax
    jz .return
    mov rbx,rax
    imul eax,esi,9
    imul ecx,edi,16
    cmp eax,ecx
    je .stretch
    jl .narrow
    mov eax,ecx
    xor edx,edx
    mov ecx,9
    div ecx
    mov esi,eax
    jmp .bars
.narrow:
    xor edx,edx
    mov ecx,16
    div ecx
    mov edi,eax
.bars:
    mov rcx,rbx
    xor edx,edx
    xor r8d,r8d
    mov r9d,[r15+area+8]
    mov eax,[r15+area+12]
    mov [rsp+32],rax
    mov qword [rsp+40],0x42         ; BLACKNESS
    call [PatBlt]
.stretch:
    mov rcx,rbx
    mov edx,[r15+area+8]
    sub edx,esi
    shr edx,1
    mov r8d,[r15+area+12]
    sub r8d,edi
    shr r8d,1
    mov r9d,esi
    mov [rsp+32],rdi
    mov qword [rsp+40],0
    mov qword [rsp+48],0
    mov qword [rsp+56],WIDTH
    mov qword [rsp+64],HEIGHT
    lea rax,[r15+SCREEN]
    mov [rsp+72],rax
    lea rax,[bitmap_info]
    mov [rsp+80],rax
    mov qword [rsp+88],0
    mov qword [rsp+96],0x00cc0020   ; SRCCOPY
    call [StretchDIBits]
    test eax,eax
    setg byte [rsp+104]
    mov rcx,[r15+window]
    mov rdx,rbx
    call [ReleaseDC]
.return:
    mov eax,[rsp+104]
    add rsp,120
    ret

bindings:
    db 37,1,'A',1,39,2,'D',2,38,4,'W',4,40,8,'S',8
    db 32,16,13,16,'Z',16,'P',32,16,64,'X',64,'M',128,0
class_name: dw __utf16__("AXG1.Game"),0
caption:    dw __utf16__("AXIOM  /  Arcade"),0
align 4, db 0
bitmap_info:
    dd 40,WIDTH,-HEIGHT
    dw 1,32
    times 6 dd 0

%include "runtime/sound.inc"
