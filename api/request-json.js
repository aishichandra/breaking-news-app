import express from 'express'
export const ARCHIVE_UPLOAD_LIMIT = 12 * 1024 * 1024
export function requestJson() {
 const standard=express.json({limit:'5mb'})
 const archive=express.json({limit:ARCHIVE_UPLOAD_LIMIT})
 return (req,res,next)=>{
  const archiveUpload=req.method==='POST'&&/^\/api\/archive\/?$/i.test(req.path)
  ;(archiveUpload?archive:standard)(req,res,error=>{
   if(error?.type==='entity.too.large')return res.status(413).json({error:archiveUpload?'Archive upload is too large. The maximum JSON request size is 12 MiB.':'Request is too large. The maximum JSON request size is 5 MiB.'})
   next(error)
  })
 }
}
