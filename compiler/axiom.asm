; AXIOM's compiler expressed in AXG1. All logic above "payload" is a graph
; of ordinary tool nodes. NASM here only serializes the binary records.
%include "runtime/layout.inc"
%include "bootstrap/graph.inc"
%include "compiler/optimize.inc"
graph 0
%define ACTIVE 0x40000
%define STACK  0x81000
%define ROOT_ID 65536

; Emit 1..4 bytes, little endian. Adjacent short writes may overlap in the
; output buffer. The next write fills the high bytes of the preceding word.
%macro emit 2
    get cursor,pc
    fx out32,cursor,%2
    v bumped,add,cursor,%1
    put pc,bumped
%endmacro
%macro reject 3
    fx if,%1
        fx error,%2,%3
    fx end
%endmacro
%macro plus_read 4
    v at,add,%3,%4
    v %1,%2,at
%endmacro
%macro align_page 2
    v rounded,add,%2,4095
    v %1,and,rounded,0xfffff000
%endmacro

; Header and exact file extent. Bound lengths before doing any arithmetic.
sys size,0
v short,ult,size,16
reject short,10,0
v magic,in32,0
v wrong,ne,magic,0x31475841
reject wrong,10,0
v kind,in32,4
v badKind,ult,1,kind
reject badKind,11,0
v profile,shl,1,kind
v count,in32,8
v none,eq,count,0
reject none,12,0
v huge,ult,65535,count
reject huge,12,0
v bytes,in32,12
v tooMuch,ult,DATA_CAP,bytes
reject tooMuch,12,0
v records,shl,count,4
v start,add,records,16
v expected,add,start,bytes
v mismatch,ne,expected,size
reject mismatch,13,0

; Select the host, then reserve the Windows x64 shadow space and align RSP.
data_at cli,tool_template
data_at gui,game_template
v host,select,kind,gui,cli
put i,0
fx loop
    get i,i
    v src,add,host,i
    v word,data32,src
    fx out32,i,word
    v next,add,i,4
    put i,next
    v more,ult,next,GRAPH_RVA
fx again,more
put pc,GRAPH_RVA
emit 4,0x28ec8348

; Node -> scope ID at 4*id. Active flags at ACTIVE+4*scope. Stack entries
; hold scope ID, opening opcode and the code position for a branch fixup.
fx store32,STACK,ROOT_ID
fx store32,(ACTIVE+ROOT_ID*4),1
fx store32,0,ROOT_ID
put frame,STACK
put index,1
data_at rows,table
data_at prefixes,arguments
liveness
fx loop
    get id,index
    get frame,frame
    v owner,load32,frame
    v offset,shl,id,4
    v header,in32,offset
    v op,and,header,65535
    plus_read imm,in32,offset,12
    v zero,eq,op,0
    reject zero,14,id
    v unknown,ult,K_last,op
    reject unknown,14,id
    v rowOff,shl,op,5
    v row,add,rows,rowOff
    v arity,data8,row
    plus_read value,data8,row,1
    plus_read mask,data8,row,2
    plus_read length,data8,row,3
    v allowed,and,mask,profile
    v forbidden,eq,allowed,0
    reject forbidden,15,id

    ; Validate even unused fields so a record has one canonical encoding.
    v constant,eq,op,K_const
    v reading,eq,op,K_get
    v writing,eq,op,K_set
    v system,eq,op,K_sys
    v state,or,reading,writing
    v special,or,state,system
    v maxSys,select,kind,4,0
    v last,select,system,maxSys,4095
    v limited,select,special,last,0
    v upper,select,constant,0xffffffff,limited
    v illegal,ult,upper,imm
    reject illegal,16,id

    plus_read uses,load8,id,USES
    v unusedResult,eq,uses,0
    v dead,and,unusedResult,value
    v live,eq,dead,0
    v arithmeticId,sub,op,K_add
    v arithmetic,ult,arithmeticId,(K_select-K_add+1)
    put canFold,arithmetic
    get nodeStart,pc
    put arg,0
    fx loop
        get arg,arg
        v delta,shl,arg,1
        v base,add,offset,delta
        plus_read refWord,in32,base,2
        v ref,and,refWord,65535
        v used,ult,arg,arity
        v unused,eq,used,0
        fx if,unused
            reject ref,17,id
        fx end
        fx if,used
            v prior,ult,ref,id
            v forward,eq,prior,0
            reject forward,18,id
            v cell,shl,ref,2
            v scope,load32,cell
            v flag,shl,scope,2
            plus_read active,load32,flag,ACTIVE
            v stale,eq,active,0
            reject stale,19,id

            plus_read inline,load8,ref,KNOWN
            plus_read literalValue,load32,cell,LITERAL
            v argOffset,shl,arg,2
            v storedAt,add,INPUTS,argOffset
            fx store32,storedAt,literalValue
            get priorKnown,canFold
            v allKnown,and,priorKnown,inline
            put canFold,allKnown
            fx if,live
                load_operand
            fx end
        fx end
        v incArg,add,arg,1
        put arg,incArg
        v another,ult,incArg,5
    fx again,another

    v id4,shl,id,2
    get allConstants,canFold
    v folded,or,constant,allConstants
    fx if,folded
        fold
        ; Discard tentative operand loads. No dynamic operand can have
        ; triggered the adjacent-producer shortcut for this node.
        put pc,nodeStart
    fx end
    v elided,or,dead,folded
    v material,eq,elided,0
    v doSpecial,and,material,special
    fx if,doSpecial
        v head,select,writing,0x8f8941,0x878b41
        emit 3,head
        v field,shl,imm,2
        v origin,select,system,SYSTEM,0
        v address,add,origin,field
        emit 4,address
    fx end

    ; Fixed instruction bodies come from our trusted encoding table.
    v copy,select,material,length,0
    fx if,copy
        put b,0
        fx loop
            get b,b
            v addr,add,row,b
            plus_read octet,data8,addr,4
            emit 1,octet
            v b1,add,b,1
            put b,b1
            v cont,ult,b1,length
        fx again,cont
    fx end
    v drawing,ult,(K_clear-1),op
    fx if,drawing
        v routine,sub,op,K_clear
        v stub,shl,routine,4
        v target,add,TEXT_RVA,stub
        emit 1,0xe8
        get callSite,pc
        v after,add,callSite,4
        v relative,sub,target,after
        emit 4,relative
    fx end

    ; Structured control flow has no user-supplied native jump targets.
    v isIf,eq,op,K_if
    v isLoop,eq,op,K_loop
    v isEnd,eq,op,K_end
    v isAgain,eq,op,K_again
    v opens,or,isIf,isLoop
    v closes,or,isEnd,isAgain
    fx if,opens
        v deep,eq,frame,(STACK+16*MAX_DEPTH)
        reject deep,20,id
        v child,add,frame,16
        put frame,child
        v flagAddr,add,id4,ACTIVE
        fx store32,flagAddr,1
        fx store32,child,id
        v tagAddr,add,child,4
        fx store32,tagAddr,op
        v patchAddr,add,child,8
        get here,pc
        fx store32,patchAddr,here
        fx if,isIf
            emit 4,0
        fx end
    fx end
    fx if,closes
        v atRoot,eq,frame,STACK
        reject atRoot,21,id
        plus_read opener,load32,frame,4
        v want,select,isEnd,K_if,K_loop
        v mixed,ne,opener,want
        reject mixed,21,id
        plus_read patch,load32,frame,8
        get here,pc
        fx if,isEnd
            v from,add,patch,4
            v jump,sub,here,from
            fx out32,patch,jump
        fx end
        fx if,isAgain
            v from,add,here,4
            v jump,sub,patch,from
            emit 4,jump
        fx end
        v owner4,shl,owner,2
        v flagAddr,add,owner4,ACTIVE
        fx store32,flagAddr,0
        v parent,sub,frame,16
        put frame,parent
    fx end
    fx if,value
        fx store32,id4,owner
        fx if,material
            emit 3,0x878941
            v result,add,VALUES,id4
            emit 4,result
        fx end
    fx end
    get endPc,pc
    v overflow,ult,(DATA_RVA-128),endPc
    reject overflow,22,id
    v id1,add,id,1
    put index,id1
    v nextNode,ult,id,count
fx again,nextNode
; Clear any tentatively emitted immediate loads after the program.
get tail,pc
%assign clearAt 0
%rep 5
    v at,add,tail,clearAt
    fx out32,at,0
    %assign clearAt clearAt+4
%endrep
get finalFrame,frame
v unclosed,ne,finalFrame,STACK
reject unclosed,21,count
emit 4,0xd231c031
emit 4,0x28c48348
emit 1,0xc3

; File alignment matches section alignment. Zero-filled virtual tails cost
; no bytes on disk. Keep at least one page in .rdata for empty payloads.
get endPc,pc
align_page dataPos,endPc
v minimum,max,bytes,1
align_page dataSize,minimum
v codeSize,sub,dataPos,TEXT_RVA
v initialized,add,dataSize,4096
fx out32,0x5c,codeSize
fx out32,0x60,initialized
fx out32,0x178,codeSize
fx out32,0x180,codeSize
fx out32,0x1a8,dataSize
fx out32,0x1ac,dataPos
fx if,bytes
    put i,0
    fx loop
        get i,i
        v from,add,start,i
        v to,add,dataPos,i
        v word,in32,from
        fx out32,to,word
        v next,add,i,4
        put i,next
        v more,ult,next,bytes
    fx again,more
fx end
v length,add,dataPos,dataSize
fx finish,length
payload:
%include "compiler/encodings.inc"
tool_template: incbin "build/tool.bin"
game_template:
%ifdef REPLAY
    incbin "build/replay.bin"
%else
    incbin "build/game.bin"
%endif
payload_end:
