; WebAssembly backend expressed in AXIOM. The macros serialize graph records
; and fixed module metadata. AXIOM performs validation and code generation.
%include "bootstrap/graph.inc"
graph 0
%define FLAGS  0x40000
%define STACK  0x81000
%define ROOT   65536
%define SYS    0x4000
%define ARENA  0x10000
%define DATA   0x120000
%define INBUF  0x530000
%define OUTBUF 0xd40000

%macro reject 3
    fx if,%1
        fx error,%2,%3
    fx end
%endmacro
%macro emit 2
    get %%here,pc
    fx out32,%%here,%2
    v %%next,add,%%here,%1
    put pc,%%next
%endmacro
; Fixed five-byte LEB for section sizes, memory offsets and i32 literals.
; The fifth group sign-extends the high four bits for signed immediates.
%macro leb 3
    v %%lo,and,%2,127
    v %%bp,and,%2,0x3f80
    v %%b,shl,%%bp,1
    v %%cp,and,%2,0x1fc000
    v %%c,shl,%%cp,2
    v %%dp,and,%2,0xfe00000
    v %%d,shl,%%dp,3
    v %%ab,or,%%lo,%%b
    v %%cd,or,%%c,%%d
    v %%abcd,or,%%ab,%%cd
    v %%low,or,%%abcd,0x80808080
    v %%high,%3,%2,28
    v %%end,and,%%high,127
    fx out32,%1,%%low
    v %%last,add,%1,4
    fx out8,%%last,%%end
%endmacro
%macro imm 1
    emit 1,0x41
    get %%start,pc
    leb %%start,%1,sar
    v %%after,add,%%start,5
    put pc,%%after
%endmacro
%macro local_op 2
    ; Local 0 always contains zero. All other indices equal AXG node IDs.
    v %%low,and,%2,127
    v %%up,shl,%%low,8
    v %%mp,and,%2,0x3f80
    v %%mid,shl,%%mp,9
    v %%hp,shr,%2,14
    v %%hi,shl,%%hp,24
    v %%join,or,%%up,%%mid
    v %%bits,or,%%join,%%hi
    v %%word,or,%%bits,(0x808000+%1)
    emit 4,%%word
%endmacro
%macro read_local 1
    local_op 0x20,%1
%endmacro
%macro read_at 4
    v %%addr,add,%3,%4
    v %1,%2,%%addr
%endmacro
%macro write_mem 2
    imm %1
    read_local %2
    emit 3,0x0236
%endmacro

sys length,0
v short,ult,length,16
reject short,10,0
v magic,in32,0
v wrong,ne,magic,0x31475841
reject wrong,10,0
v kind,in32,4
v invalid,ult,1,kind
reject invalid,11,0
v profile,shl,1,kind
v count,in32,8
v empty,eq,count,0
reject empty,12,0
; Browsers limit one function to 50,000 locals, including the zero local.
v huge,ult,49999,count
reject huge,12,0
v bytes,in32,12
v excess,ult,0x400000,bytes
reject excess,12,0
v nbytes,shl,count,4
v dataStart,add,nbytes,16
v expected,add,dataStart,bytes
v mismatch,ne,expected,length
reject mismatch,13,0

; All games import the same six-i32 drawing hook. Tools need no imports.
data_at preTool,toolModule
data_at preGame,gameModule
data_at endTool,toolEnd
data_at endGame,gameEnd
v head,select,kind,preGame,preTool
v afterHead,select,kind,endGame,endTool
v prelen,sub,afterHead,head
put x,0
fx loop
    get i,x
    v src,add,head,i
    v b,data8,src
    fx out8,i,b
    v next,add,i,1
    put x,next
    v more,ult,next,prelen
fx again,more
v functions,add,prelen,5
fx out8,functions,1
v sizeAt,add,functions,1
v bodyAt,add,sizeAt,5
fx out8,bodyAt,1
v localsAt,add,bodyAt,1
v locals,add,count,1
leb localsAt,locals,shr
v typeAt,add,localsAt,5
fx out8,typeAt,0x7f
v begin,add,typeAt,1
put pc,begin

data_at rows,table
data_at arithmetic,arithmeticOps
fx store32,STACK,ROOT
fx store32,(FLAGS+ROOT*4),1
fx store32,0,ROOT
put frame,STACK
put id,1
fx loop
    get id,id
    get frame,frame
    v owner,load32,frame
    v pos,shl,id,4
    v header,in32,pos
    v op,and,header,65535
    read_at immediate,in32,pos,12
    v zero,eq,op,0
    reject zero,14,id
    v later,ult,K_last,op
    reject later,14,id
    v off,shl,op,4
    v row,add,rows,off
    read_at arity,data8,row,8
    read_at value,data8,row,9
    read_at mask,data8,row,10
    v ok,and,mask,profile
    v forbidden,eq,ok,0
    reject forbidden,15,id

    v constant,eq,op,K_const
    v reading,eq,op,K_get
    v writing,eq,op,K_set
    v system,eq,op,K_sys
    v state,or,reading,writing
    v maxField,select,kind,4,0
    v limit,select,system,maxField,0
    v constrained,select,state,4095,limit
    v bound,select,constant,0xffffffff,constrained
    v illegal,ult,bound,immediate
    reject illegal,16,id
    put edgeNo,0
    fx loop
        get j,edgeNo
        v two,shl,j,1
        v edgeBase,add,pos,two
        read_at raw,in32,edgeBase,2
        v ref,and,raw,65535
        v used,ult,j,arity
        v unused,eq,used,0
        fx if,unused
            reject ref,17,id
        fx end
        fx if,used
            v earlier,ult,ref,id
            v forward,eq,earlier,0
            reject forward,18,id
            v ref4,shl,ref,2
            v scope,load32,ref4
            v scope4,shl,scope,2
            read_at flag,load32,scope4,FLAGS
            v stale,eq,flag,0
            reject stale,19,id
        fx end
        v j1,add,j,1
        put edgeNo,j1
        v againEdge,ult,j1,5
    fx again,againEdge
    v a,shr,header,16
    read_at pair,in32,pos,4
    v b,and,pair,65535
    v c,shr,pair,16
    v id4,shl,id,2
    v field,shl,immediate,2
    fx if,constant
        imm immediate
    fx end
    v load,or,reading,system
    fx if,load
        v base,select,system,SYS,0
        v address,add,base,field
        imm address
        emit 3,0x0228
    fx end
    fx if,writing
        write_mem field,a
    fx end

    v binaryOffset,sub,op,K_add
    v binary,ult,binaryOffset,(K_ult-K_add+1)
    fx if,binary
        v divOffset,sub,op,K_div
        v division,ult,divOffset,2
        fx if,division
            read_local b
            emit 2,0x7f04
        fx end
        read_local a
        read_local b
        v atOp,add,arithmetic,binaryOffset
        v opcode,data8,atOp
        emit 1,opcode
        fx if,division
            emit 4,0x0b004105
        fx end
    fx end
    v minimum,eq,op,K_min
    v maximum,eq,op,K_max
    v clamp,or,minimum,maximum
    fx if,clamp
        read_local a
        read_local b
        read_local a
        read_local b
        v test,select,minimum,0x1b48,0x1b4a
        emit 2,test
    fx end
    v choose,eq,op,K_select
    fx if,choose
        read_local b
        read_local c
        read_local a
        emit 1,0x1b
    fx end

    ; Preserve masked starting addresses, unaligned reads and private padding.
    v memOp,sub,op,K_data8
    v mem,ult,memOp,6
    v fileOp,sub,op,K_in8
    v file,ult,fileOp,4
    v access,or,mem,file
    fx if,access
        v asset,ult,memOp,2
        v putMem,ult,K_load32,op
        v input,ult,fileOp,2
        v output,eq,input,0
        v store,select,file,output,putMem
        v small,and,op,1
        v mmask,select,asset,0x3fffff,0xfffff
        v andMask,select,file,0x7fffff,mmask
        v localBase,select,asset,DATA,ARENA
        v fileBase,select,input,INBUF,OUTBUF
        v origin,select,file,fileBase,localBase
        read_local a
        imm andMask
        emit 1,0x71
        fx if,store
            read_local b
        fx end
        v loadOp,select,small,0x2d,0x28
        v storeOp,select,small,0x3a,0x36
        v operation,select,store,storeOp,loadOp
        emit 2,operation
        get offsetAt,pc
        leb offsetAt,origin,shr
        v endAt,add,offsetAt,5
        put pc,endAt
    fx end

    v isIf,eq,op,K_if
    v isLoop,eq,op,K_loop
    v isEnd,eq,op,K_end
    v isAgain,eq,op,K_again
    v opens,or,isIf,isLoop
    v closes,or,isEnd,isAgain
    fx if,opens
        v deep,eq,frame,(STACK+8*64)
        reject deep,20,id
        v child,add,frame,8
        put frame,child
        v flagAddr,add,id4,FLAGS
        fx store32,flagAddr,1
        fx store32,child,id
        v tagAddr,add,child,4
        fx store32,tagAddr,op
        fx if,isIf
            read_local a
        fx end
        v control,select,isIf,0x4004,0x4003
        emit 2,control
    fx end
    fx if,closes
        v root,eq,frame,STACK
        reject root,21,id
        read_at opener,load32,frame,4
        v want,select,isEnd,K_if,K_loop
        v bad,ne,want,opener
        reject bad,21,id
        v owner4,shl,owner,2
        v flagAt,add,FLAGS,owner4
        fx store32,flagAt,0
        v parent,sub,frame,8
        put frame,parent
        fx if,isAgain
            read_local a
            emit 2,0x0d
        fx end
        emit 1,0x0b
    fx end
    v finished,eq,op,K_finish
    fx if,finished
        read_local a
        emit 1,0x0f
    fx end
    v failure,eq,op,K_error
    fx if,failure
        write_mem (SYS+20),a
        write_mem (SYS+24),b
        emit 3,0x0f7f41
    fx end
    v draw,ult,(K_clear-1),op
    fx if,draw
        imm op
        read_at moreArgs,in32,pos,8
        v d,and,moreArgs,65535
        v e,shr,moreArgs,16
        read_local a
        read_local b
        read_local c
        read_local d
        read_local e
        emit 2,0x10
    fx end
    fx if,value
        fx store32,id4,owner
        local_op 0x21,id
    fx end
    v inc,add,id,1
    put id,inc
    v remains,ult,id,count
fx again,remains
get final,frame
v open,ne,final,STACK
reject open,21,count
emit 3,0x0b0041
get tail,pc
v codeSize,sub,tail,functions
v bodySize,sub,tail,bodyAt
leb prelen,codeSize,shr
leb sizeAt,bodySize,shr
fx if,bytes
    ; One active data segment. Constant vectors remain outside writable areas.
    emit 1,11
    v sectionSize,add,bytes,14
    get sectionAt,pc
    leb sectionAt,sectionSize,shr
    v segment,add,sectionAt,5
    put pc,segment
    emit 2,1
    imm DATA
    emit 1,0x0b
    get payloadSizeAt,pc
    leb payloadSizeAt,bytes,shr
    v body,add,payloadSizeAt,5
    put x,0
    fx loop
        get index,x
        v from,add,dataStart,index
        v to,add,body,index
        v word,in32,from
        fx out32,to,word
        v next,add,index,4
        put x,next
        v more,ult,next,bytes
    fx again,more
    v total,add,body,bytes
    put pc,total
fx end
get result,pc
fx finish,result

payload:
%define SCHEMA_ONLY
%include "compiler/encodings.inc"
arithmeticOps:
    db 0x6a,0x6b,0x6c,0x6e,0x70,0x71,0x72,0x73
    db 0x74,0x76,0x75,0x46,0x47,0x48,0x49
%macro header 1
    db 0,'asm',1,0,0,0
%if %1
    db 1,14,2, 0x60,0,1,0x7f, 0x60,6,0x7f,0x7f,0x7f,0x7f,0x7f,0x7f,0
    db 2,12,1,3,'env',4,'draw',0,1
%else
    db 1,5,1, 0x60,0,1,0x7f
%endif
    db 3,2,1,0
    db 5,4,1,0,0xd5,2
    db 7,16,2,6,'memory',2,0,3,'run',0,%1
    db 10
%endmacro
toolModule: header 0
toolEnd:
gameModule: header 1
gameEnd:
payload_end:
