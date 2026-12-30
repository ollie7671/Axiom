; A 480x270 top-down framebuffer, integer-scaled when possible. Rendering
; helpers use a private register convention with R10D as the fifth argument.
    jmp near clear
    pad TEXT_RVA+16
    jmp near rectangle
    pad TEXT_RVA+32
    jmp near sprite
    pad TEXT_RVA+48
    jmp near text
    pad TEXT_RVA+64
    jmp near number
    pad TEXT_RVA+80
%ifdef REPLAY
    ret
%else
    jmp near sfx
%endif

%define digits   (PRIVATE+192)
%define keys     (SYSTEM+4)
%define pressed  (SYSTEM+8)
%define released (SYSTEM+12)
