// Follow the desktop until the user picks an appearance for this session.
(()=>{
 const system=matchMedia('(prefers-color-scheme: dark)')
 let choice
 try{choice=sessionStorage.getItem('appearance')}catch{}
 function apply(){
   const dark=choice ? choice==='dark' : system.matches
   document.documentElement.dataset.theme=dark?'dark':'light'
   const button=document.getElementById('appearance')
   if(button){
     button.setAttribute('aria-pressed',String(dark))
     button.title=dark?'切换到浅色外观':'切换到深色外观'
   }
 }
 apply()
 system.addEventListener('change',apply)
 document.addEventListener('DOMContentLoaded',()=>{
   apply()
   document.getElementById('appearance').onclick=()=>{
     choice=document.documentElement.dataset.theme==='dark'?'light':'dark'
     try{sessionStorage.setItem('appearance',choice)}catch{}
     apply()
   }
 })
})()
