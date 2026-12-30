; Convert a verified graph to a lossless listing with numeric node names.
; This is a projection for agents and diffs. Use axiom.exe for validation.
%include "bootstrap/graph.inc"
graph 0
%macro bad_if 2
    fx if,%1
        fx error,%2,0
    fx end
%endmacro
%macro send 2
    get writeAt,pc
    fx out32,writeAt,%2
    v writeNext,add,writeAt,%1
    put pc,writeNext
%endmacro
%macro decimal 1
    ; Decimal text, including a digit for zero.
    put remain,%1
    put ndigit,0
    fx loop
        get digits,ndigit
        get current,remain
        v digit,mod,current,10
        v ascii,add,digit,48
        fx store8,digits,ascii
        v left,div,current,10
        put remain,left
        v oneMore,add,digits,1
        put ndigit,oneMore
    fx again,left
    fx loop
        get index,ndigit
        v j,sub,index,1
        v octet,load8,j
        send 1,octet
        put ndigit,j
    fx again,j
%endmacro
%macro edge_name 1
    send 1,32
    fx if,%1
        send 1,110
    fx end
    decimal %1
%endmacro
sys size,0
v magic,in32,0
v bad,ne,magic,0x31475841
bad_if bad,10
v kind,in32,4
v wrong,ult,1,kind
bad_if wrong,11
v n,in32,8
v zero,eq,n,0
bad_if zero,12
v big,ult,65535,n
bad_if big,12
v assetBytes,in32,12
v tooBig,ult,0x7ffe0,assetBytes
bad_if tooBig,36
v records,shl,n,4
v dataStart,add,records,16
v end,add,dataStart,assetBytes
v mismatch,ne,size,end
bad_if mismatch,13
lit tool,"tool"
lit game,"game"
v mode,select,kind,game,tool
send 4,mode
send 1,10

data_at names,table
put index,1
fx loop
    get id,index
    v offset,shl,id,4
    v raw,in32,offset
    v op,and,raw,65535
    v none,eq,op,0
    bad_if none,14
    v invalid,ult,K_last,op
    bad_if invalid,14
    v opOffset,shl,op,4
    v entry,add,names,opOffset
    put i,0
    fx loop
        get i,i
        v pos,add,entry,i
        v ch,data8,pos
        fx if,ch
            send 1,ch
        fx end
        v next,add,i,1
        put i,next
        v more,ult,next,8
    fx again,more
    v byte8,add,entry,8
    v byte9,add,entry,9
    v arity,data8,byte8
    v returns,data8,byte9
    fx if,returns
        edge_name id
    fx end
    v hasImm,ult,op,5
    fx if,hasImm
        v field,add,offset,12
        v value,in32,field
        send 1,32
        decimal value
    fx end
    fx if,arity
        put input,0
        fx loop
            get arg,input
            v pos,shl,arg,1
            v base,add,offset,2
            v at,add,base,pos
            v bits,in32,at
            v ref,and,bits,65535
            edge_name ref
            v following,add,arg,1
            put input,following
            v another,ult,following,arity
        fx again,another
    fx end
    send 1,10
    v nextId,add,id,1
    put index,nextId
    v repeat,ult,id,n
fx again,repeat

; Data is emitted as a byte stream. The payload does not retain names.
lit bytePrefix,"byte"
fx if,assetBytes
    put dataIndex,0
    fx loop
        get b,dataIndex
        v col,and,b,31
        v first,eq,col,0
        fx if,first
            send 4,bytePrefix
            send 1,115
        fx end
        v at,add,dataStart,b
        v value,in8,at
        send 1,32
        decimal value
        v last,eq,col,31
        fx if,last
            send 1,10
        fx end
        v after,add,b,1
        put dataIndex,after
        v more,ult,after,assetBytes
    fx again,more
    send 1,10
fx end
get total,pc
fx finish,total
payload:
%define SCHEMA_ONLY
%include "compiler/encodings.inc"
payload_end:
