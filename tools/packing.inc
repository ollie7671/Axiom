; AX text transport helpers. Every macro expands to AXG operations.
%define SYMBOLS    0x80000
%define ARGS       0x7ffe0
%define MAX_ASSETS ARGS
%define TOOL       (K_last+1)
%define GAME       (K_last+2)
%define STRING     (K_last+3)
%define ASSET      (K_last+4)
%define BYTES      (K_last+5)
%define WORDS      (K_last+6)
%define PIXELS     (K_last+7)
%define LAST_WORD  PIXELS

%macro check 2
    fx if,%1
        fx error,%2,line
    fx end
%endmacro
%macro read_plus 4
    v probe,add,%3,%4
    v %1,%2,probe
%endmacro
%macro white 2
    v space,eq,%2,32
    v tab,eq,%2,9
    v %1,or,space,tab
%endmacro
%macro skip_space 0
    fx loop
        get p,pos
        v c,in8,p
        white blank,c
        v advanced,add,p,blank
        put pos,advanced
    fx again,blank
%endmacro

; Tokens are nonempty runs separated by spaces or tabs. Semicolon starts
; a comment except in the remainder of a string line.
%macro token 0
    skip_space
    get first,pos
    put hash,0
    fx loop
        get cursor,pos
        v c,in8,cursor
        white blank,c
        v comment,eq,c,59
        v eol,eq,cursor,limit
        v separator,or,blank,comment
        v stop,or,separator,eol
        v more,eq,stop,0
        fx if,more
            get acc,hash
            v mul,mul,acc,33
            v hash,add,mul,c
            put hash,hash
            v step,add,cursor,1
            put pos,step
        fx end
    fx again,more
    get last,pos
    get hash,hash
    v len,sub,last,first
    v empty,eq,len,0
    v lead,in8,first
%endmacro

; Reject invalid digits and overflow. Decimal and 0x literals may have a
; leading minus. Magnitude is bounded to 32 bits before negation.
%macro digit 2
    v n,sub,%2,48
    v decimal,ult,n,10
    v lower,or,%2,32
    v alpha,sub,lower,97
    v hexLetter,ult,alpha,6
    v valid,or,decimal,hexLetter
    v invalid,eq,valid,0
    check invalid,35
    v hex,add,alpha,10
    v %1,select,decimal,n,hex
%endmacro
%macro parse_number 0
    v negative,eq,lead,45
    v unsignedStart,add,first,negative
    v raw,in32,unsignedStart
    v prefix,and,raw,0xffff
    v isHex,eq,prefix,0x7830
    v skip,shl,isHex,1
    v begin,add,unsignedStart,skip
    v base,select,isHex,16,10
    v digits,ult,begin,last
    v none,eq,digits,0
    check none,35
    put j,begin
    put magnitude,0
    fx loop
        get j,j
        v ch,in8,j
        digit d,ch
        v small,ult,d,base
        v bad,eq,small,0
        check bad,35
        get m,magnitude
        v room,sub,0xffffffff,d
        v bound,div,room,base
        v overflow,ult,bound,m
        check overflow,35
        v product,mul,m,base
        v sum,add,product,d
        put magnitude,sum
        v inc,add,j,1
        put j,inc
        v moreDigits,ult,inc,last
    fx again,moreDigits
    get magnitude,magnitude
    v negated,sub,0,magnitude
    v number,select,negative,negated,magnitude
%endmacro
%macro numeric 0
    v digit0,sub,lead,48
    v decStart,ult,digit0,10
    v minus,eq,lead,45
    v isNumber,or,decStart,minus
%endmacro

; Exact symbol lookup with open addressing. Collisions compare the complete
; input spans. Hash matches alone never select a node. ID zero marks empty.
%macro symbol 4
    put probeIndex,%3
    put tries,0
    fx loop
        get probeIndex,probeIndex
        v bucket,and,probeIndex,32767
        v delta,shl,bucket,4
        v addr,add,SYMBOLS,delta
        v existing,load32,addr
        v free,eq,existing,0
        put match,0
        read_plus savedHash,load32,addr,4
        read_plus savedLen,load32,addr,8
        v sameHash,eq,savedHash,%3
        v sameLen,eq,savedLen,%2
        v maybe,and,sameHash,sameLen
        fx if,maybe
            read_plus prior,load32,addr,12
            put k,0
            fx loop
                get k,k
                v lhs,add,%1,k
                v rhs,add,prior,k
                v l,in8,lhs
                v r,in8,rhs
                v same,eq,l,r
                put match,same
                v inc,add,k,1
                put k,inc
                v ahead,ult,inc,%2
                v comparing,and,same,ahead
            fx again,comparing
        fx end
        get match,match
        v found,or,free,match
        v retry,eq,found,0
        fx if,found
            %ifidn %4,lookup
                check free,34
                put operand,existing
            %else
                check match,33
                fx store32,addr,%4
                v a1,add,addr,4
                fx store32,a1,%3
                v a2,add,addr,8
                fx store32,a2,%2
                v a3,add,addr,12
                fx store32,a3,%1
            %endif
        fx end
        get tries,tries
        v full,eq,tries,32768
        check full,36
        v tries1,add,tries,1
        put tries,tries1
        v move,add,probeIndex,1
        put probeIndex,move
    fx again,retry
%endmacro

%macro next_id 0
    get old,count
    v full,eq,old,65535
    check full,36
    v node,add,old,1
    put count,node
    v destination,shl,node,4
%endmacro
%macro write_field 2
    v dest,add,destination,%1
    fx out32,dest,%2
%endmacro
%macro write_const 1
    next_id
    fx out32,destination,K_const
    write_field 12,%1
%endmacro

%macro asset_byte 2
    get tail,assets
    v nextTail,add,tail,%1
    v full,ult,MAX_ASSETS,nextTail
    check full,36
    %if %1 = 1
        fx store8,tail,%2
    %else
        fx store32,tail,%2
    %endif
    put assets,nextTail
%endmacro
