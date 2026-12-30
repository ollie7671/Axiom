; NASM flat image. No linker, import libraries, object files, or CRT.
; Build with -DGAME, -DREPLAY, -DTOOL or -DSEED (tool with the trusted interpreter).
bits 64
default rel
org 0
%include "runtime/layout.inc"
%ifdef GAME
    %define BSS_SIZE GAME_BSS
    %define SUBSYSTEM 2
%else
    %ifdef REPLAY
        %define BSS_SIZE GAME_BSS
    %else
        %define BSS_SIZE TOOL_BSS
    %endif
    %define SUBSYSTEM 3
%endif
%ifdef SEED
    %define CODE_SIZE (seed_data - TEXT_RVA)
    %define DATA_POS seed_data
    %define DATA_SIZE (seed_end - seed_data)
%else
    ; Initial sizes patched by compiler/axiom.asm during emission.
    %define CODE_SIZE (GRAPH_RVA - TEXT_RVA)
    %define DATA_POS GRAPH_RVA
    %define DATA_SIZE 0
%endif
%macro pad 1
    times (%1) - ($-$$) db 0
%endmacro
image:
    db "MZ"
    pad 0x3c
    dd 0x40
    db "PE",0,0
    dw 0x8664,4
    dd 0,0,0
    dw 240,0x22                 ; executable, large address aware
    dw 0x20b,0                   ; PE32+, linker version
    dd CODE_SIZE,0x1000+DATA_SIZE,BSS_SIZE
    dd ENTRY_RVA,TEXT_RVA
    dq 0x140000000
    dd 4096,4096
    dw 6,0, 0,0, 6,0
    dd 0,BSS_RVA+BSS_SIZE,4096,0
    dw SUBSYSTEM,0x160           ; high entropy, ASLR and NX
    dq 0x100000,0x1000,0x100000,0x1000
    dd 0,16
    dq 0
    dd imports-$$,imports_end-imports
    times 3 dq 0
    dd reloc-$$,12
    times 6 dq 0
    dd iat-$$,iat_end-iat
    times 3 dq 0
    db '.idata',0,0
    dd 4096,4096,4096,4096,0,0,0,0x40000040
    db '.text',0,0,0
    dd CODE_SIZE,TEXT_RVA,CODE_SIZE,TEXT_RVA,0,0,0,0x60000020
    db '.rdata',0,0
    dd DATA_CAP+4096,DATA_RVA,DATA_SIZE,DATA_POS,0,0,0,0x40000040
    db '.bss',0,0,0,0
    dd BSS_SIZE,BSS_RVA,0,0,0,0,0,0xc0000080
    pad 4096

; All internal code is RIP relative. The no-op relocation block permits ASLR.
reloc: dd TEXT_RVA,12,0

%macro dll 2-*
    %xdefine module %1
    %if phase = 0
        dd module %+ _lookup-$$,0,0,module %+ _name-$$,module %+ _iat-$$
    %elif phase = 1
        module %+ _lookup:
    %elif phase = 2
        module %+ _iat:
    %else
        %defstr filename module
        module %+ _name: db filename,'.dll',0
    %endif
    %rep %0-1
        %rotate 1
        %if phase = 1
            dq hn_ %+ %1-$$
        %elif phase = 2
            %1: dq hn_ %+ %1-$$
        %elif phase = 3
            align 2, db 0
            %defstr symbol %1
            hn_ %+ %1: dw 0
            db symbol,0
        %endif
    %endrep
    %if phase = 1 || phase = 2
        dq 0
    %endif
%endmacro
%assign phase 0
imports:
%rep 4
    %ifdef GAME
        dll KERNEL32, ExitProcess, GetModuleHandleW, QueryPerformanceCounter, QueryPerformanceFrequency, Sleep
        dll USER32, RegisterClassExW, CreateWindowExW, DefWindowProcW, AdjustWindowRect, LoadCursorW, PeekMessageW, TranslateMessage, DispatchMessageW, GetDC, ReleaseDC, GetClientRect, GetForegroundWindow, GetAsyncKeyState, SetProcessDPIAware, GetSystemMetrics
        dll GDI32, StretchDIBits, PatBlt
        dll WINMM, PlaySoundW, timeBeginPeriod, timeEndPeriod
    %else
        %ifdef REPLAY
        dll KERNEL32, ExitProcess, GetCommandLineW, CreateFileW, GetFileSizeEx, ReadFile, WriteFile, CloseHandle, GetStdHandle, QueryPerformanceCounter, QueryPerformanceFrequency
        %else
        dll KERNEL32, ExitProcess, GetCommandLineW, CreateFileW, GetFileSizeEx, ReadFile, WriteFile, CloseHandle, GetStdHandle
        %endif
        dll SHELL32, CommandLineToArgvW
    %endif
    %if phase = 0
        times 5 dd 0
        imports_end:
        align 8, db 0
    %elif phase = 1
        iat:
    %elif phase = 2
        iat_end:
    %endif
    %assign phase phase+1
%endrep
    pad TEXT_RVA
%ifdef GAME
    %define DRAW
%elifdef REPLAY
    %define DRAW
%endif
%ifdef DRAW
    %include "runtime/graphics.inc"
%endif
%ifdef GAME
    %include "runtime/game.inc"
%else
    %include "runtime/tool.inc"
%endif
%ifdef REPLAY
    %include "runtime/replay.inc"
%endif
%ifdef DRAW
    %include "runtime/draw.inc"
    %include "runtime/mesh.inc"
%endif
    pad GRAPH_RVA
graph_entry:
%ifdef SEED
    %include "bootstrap/seed.inc"
    align 4096, db 0
seed_data equ $-$$
    incbin "build/axiom.axg"
    align 4096, db 0
seed_end equ $-$$
%endif
