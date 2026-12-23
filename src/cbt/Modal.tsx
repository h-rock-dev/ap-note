import {useLayoutEffect,useRef,type ReactNode} from 'react'

export default function Modal({title,children,close,className}:{
  title:string;children:ReactNode;close:()=>void;className:string
}){
  const ref=useRef<HTMLDialogElement>(null)
  useLayoutEffect(()=>{
    const el=ref.current!
    el.showModal()
    // React's autoFocus runs before showModal, while the dialog is still hidden.
    el.querySelector<HTMLElement>('[data-initial]')?.focus()
    return ()=>el.close()
  },[title])
  return <dialog ref={ref} aria-label={title} className={className}
    onCancel={e=>{e.preventDefault();close()}}>{children}</dialog>
}
