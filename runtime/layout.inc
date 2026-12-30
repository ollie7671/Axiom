; Layout shared by the templates, graph compiler and stage-zero interpreter.
%define TEXT_RVA   0x2000
%define ENTRY_RVA  0x2100
%define GRAPH_RVA  0x4000
%define DATA_RVA   0x400000
%define BSS_RVA    0x801000
%define DATA_CAP   0x400000
%define FILE_CAP   0x800000
%define ARENA_CAP  0x100000

; Everything below is relative to R15. Only slots and the arena are writable
; by AXG operations. Node zero and the rest of the section start zero-filled.
%define VALUES     0x4000
%define SYSTEM     0x44000
%define PRIVATE    0x45000
%define ARENA      0x80000
%define INPUT      (ARENA + ARENA_CAP + 0x1000)
%define OUTPUT     (INPUT + FILE_CAP + 0x1000)
%define TOOL_BSS   (OUTPUT + FILE_CAP + 0x1000)
%ifdef REPLAY
    %define SCREEN TOOL_BSS
%else
    %define SCREEN INPUT
%endif
%define WIDTH      480
%define HEIGHT     270
%define DEPTH      (SCREEN + 0x80000)
%define VERTICES   (DEPTH + 0x80000)
%define PROJECTED  (VERTICES + 0x10000)
%define GAME_BSS   (PROJECTED + 0x10000)
%define MAX_DEPTH  64
