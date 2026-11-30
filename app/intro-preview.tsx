'use client';
import {useEffect,useState} from 'react';
import {marked} from 'marked';
import DOMPurify from 'dompurify';
export default function IntroPreview({source,format}:{source:string;format:string}){
 const [html,setHtml]=useState('');
 useEffect(()=>{try{const raw=format==='HTML'?source:marked.parse(source,{async:false});const safe=DOMPurify.sanitize(raw,{ALLOWED_TAGS:['div','section','article','span','p','br','hr','h1','h2','h3','h4','h5','h6','b','strong','i','em','u','s','del','blockquote','ul','ol','li','table','thead','tbody','tr','th','td','details','summary','a','img','pre','code'],ALLOWED_ATTR:['href','src','alt','title','width','height','open','colspan','rowspan'],ALLOW_DATA_ATTR:false});setHtml(safe)}catch{setHtml('')}},[source,format]);
 return <div className="intro-preview" style={{overflowWrap:'anywhere',overflowX:'auto',lineHeight:1.65}} dangerouslySetInnerHTML={{__html:html}}/>;
}
