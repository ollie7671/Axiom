; Symbolic notation for producing AXG1 records with NASM's data directives.
; No instructions are assembled by these macros. Every edge is a prior ID.
%include "compiler/ops.inc"
%assign nodes 0
%assign slots 0
%macro graph 1
    db "AXG1"
    dd %1, (payload-$$-16)/16, payload_end-payload
%endmacro
%macro record 7
    %assign nodes nodes+1
    dw K_ %+ %1, %2, %3, %4, %5, %6
    dd %7
%endmacro
%macro lit 2
    record const,0,0,0,0,0,%2
    %assign n_%{1} nodes
%endmacro
%macro edge 2
    %ifid %2
        %assign %1 n_%{2}
    %elif (%2) = 0
        %assign %1 0
    %else
        record const,0,0,0,0,0,%2
        %assign %1 nodes
    %endif
%endmacro
%macro v 2-7 0,0,0,0,0
    edge %%a,%3
    edge %%b,%4
    edge %%c,%5
    edge %%d,%6
    edge %%e,%7
    record %2,%%a,%%b,%%c,%%d,%%e,0
    %assign n_%{1} nodes
%endmacro
%macro fx 1-6 0,0,0,0,0
    v _effect,%1,%2,%3,%4,%5,%6
%endmacro
%macro slot_id 1
    %ifndef s_%{1}
        %assign s_%{1} slots
        %assign slots slots+1
    %endif
%endmacro
%macro get 2
    slot_id %2
    record get,0,0,0,0,0,s_%{2}
    %assign n_%{1} nodes
%endmacro
%macro put 2
    slot_id %1
    edge %%a,%2
    record set,%%a,0,0,0,0,s_%{1}
%endmacro
%macro sys 2
    record sys,0,0,0,0,0,%2
    %assign n_%{1} nodes
%endmacro
%macro data_at 2
    lit %1,(%2-payload)
%endmacro
