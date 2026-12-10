import React from 'react';
import {CircleAlert,CircleCheck} from 'lucide-react';
import {Disclosure,Notice,cx} from '../../ui';
import '../../next/manage.css';

/** 학원 운영·수강료·개인정보 화면이 함께 쓰는 작은 부품. 모양만 다루고 동작은 각 화면에 둔다. */

/** 처리 결과. 오류는 알림(alert), 완료는 상태(status)로 읽힌다. */
export function Messages({error,message}:{error?:React.ReactNode;message?:React.ReactNode}){
  if(!error&&!message)return null;
  return <div className="mg-msgs">
    {error&&<Notice tone="danger" icon={<CircleAlert size={20}/>}>{error}</Notice>}
    {message&&<Notice tone="ok" role="status" icon={<CircleCheck size={20}/>}>{message}</Notice>}
  </div>;
}

/** 학원 운영 화면의 접기 묶음: 공통 Disclosure에 운영 화면의 두 단계(card: 화면에 바로 놓는 흰 카드, 기본: 카드 안의 작은 묶음)를 입힌다. */
export function Fold({title,aside,card,open,hidden,onToggle,className,children}:{
  title:React.ReactNode;aside?:React.ReactNode;card?:boolean;open?:boolean;hidden?:boolean;
  onToggle?:React.ReactEventHandler<HTMLDetailsElement>;className?:string;children?:React.ReactNode;
}){
  return <Disclosure summary={title} aside={aside} open={open} hidden={hidden} onToggle={onToggle} className={cx('mg-fold',className)}
    data-level={card?'card':'inner'} heading={card?'h2':undefined} titleClassName={card?'mg-fold__title':undefined}>{children}</Disclosure>;
}

/** 한 번에 잠그는 입력 묶음. */
export function FormSet({disabled,legend,children}:{disabled?:boolean;legend?:React.ReactNode;children:React.ReactNode}){
  return <fieldset className="mg-set" disabled={disabled}>{legend&&<legend>{legend}</legend>}{children}</fieldset>;
}

/** 확인 칸 여러 개의 묶음. */
export function CheckGroup({legend,column,children}:{legend:React.ReactNode;column?:boolean;children:React.ReactNode}){
  return <fieldset className="mg-group"><legend>{legend}</legend><div className={cx('mg-checks',column&&'mg-checks--col')}>{children}</div></fieldset>;
}
