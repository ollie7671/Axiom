; Scratch layout beyond the scope stack. IDs are u16. A use count saturates
; at two because the emitter only distinguishes dead, single and shared.
%define KNOWN   0x83000
%define USES    0x94000
%define INPUTS  0xa5000
%define LITERAL 0xc0000

; Work back from effect nodes. Only a live consumer makes its inputs live.
; All records, including dead ones, are still validated in the forward pass.
%macro liveness 0
    put reverse,count
    fx loop
        get rev,reverse
        v recordAt,shl,rev,4
        v tagWord,in32,recordAt
        v opcode,and,tagWord,65535
        v unknown,ult,K_last,opcode
        reject unknown,14,rev
        v index32,shl,opcode,5
        v descriptor,add,rows,index32
        plus_read pure,data8,descriptor,1
        plus_read needed,load8,rev,USES
        v effect,eq,pure,0
        v keep,or,effect,needed
        fx if,keep
            v argc,data8,descriptor
            fx if,argc
                put useIndex,0
                fx loop
                    get edgeNo,useIndex
                    v pair,shl,edgeNo,1
                    v fields,add,recordAt,pair
                    plus_read raw,in32,fields,2
                    v edgeId,and,raw,65535
                    v address,add,USES,edgeId
                    v oldCount,load8,address
                    v plus,add,oldCount,1
                    v saturated,min,plus,2
                    fx store8,address,saturated
                    v following,add,edgeNo,1
                    put useIndex,following
                    v further,ult,following,argc
                fx again,further
            fx end
        fx end
        v prev,sub,rev,1
        put reverse,prev
    fx again,prev
    fx store8,KNOWN,1
%endmacro

%macro fold_binary 1
    v matched,eq,op,K_%{1}
    fx if,matched
        v computed,%1,left,right
        fx store32,constantAt,computed
    fx end
%endmacro

; A folded node is an inline literal for subsequent consumers. Folding uses
; AXIOM's own arithmetic, including its unsigned division-by-zero semantics.
%macro fold 0
    v constantAt,add,LITERAL,id4
    v flagAt,add,KNOWN,id
    fx store8,flagAt,1
    fx if,constant
        fx store32,constantAt,imm
    fx end
    fx if,arithmetic
        v left,load32,INPUTS
        v right,load32,(INPUTS+4)
        fold_binary add
        fold_binary sub
        fold_binary mul
        fold_binary div
        fold_binary mod
        fold_binary and
        fold_binary or
        fold_binary xor
        fold_binary shl
        fold_binary shr
        fold_binary sar
        fold_binary eq
        fold_binary ne
        fold_binary lt
        fold_binary ult
        fold_binary min
        fold_binary max
        v ternary,eq,op,K_select
        fx if,ternary
            v third,load32,(INPUTS+8)
            v choice,select,left,right,third
            fx store32,constantAt,choice
        fx end
    fx end
%endmacro

; EAX still contains the immediately preceding producer in a straight-line
; pair. On its only use we can erase the seven-byte store as well as avoid
; the memory load. A structured boundary is never a value-producing node.
%macro load_operand 0
    v previousId,sub,id,1
    v adjacent,eq,ref,previousId
    v first,eq,arg,0
    v pair,and,adjacent,first
    v dynamic,eq,inline,0
    v reuse,and,pair,dynamic
    fx if,reuse
        plus_read uses,load8,ref,USES
        v single,eq,uses,1
        fx if,single
            get current,pc
            v rewound,sub,current,7
            put pc,rewound
        fx end
        emit 2,0xc189
    fx end
    v loadNeeded,eq,reuse,0
    fx if,loadNeeded
        v argIndex,shl,arg,3
        v prefix,add,prefixes,argIndex
        v load,data32,prefix
        plus_read move,data32,prefix,4
        v instruction,select,inline,move,load
        v low,ult,arg,2
        v width,select,low,1,2
        v prefixSize,select,inline,width,3
        emit prefixSize,instruction
        v disp,add,cell,VALUES
        v operand,select,inline,literalValue,disp
        emit 4,operand
    fx end
%endmacro
