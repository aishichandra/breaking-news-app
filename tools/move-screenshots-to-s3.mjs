// Moves screenshots from MongoDB to S3. Needs MONGODB_URI, S3_BUCKET and AWS_*:
//   node --env-file=api/.env tools/move-screenshots-to-s3.mjs            copy and verify only
//   node --env-file=api/.env tools/move-screenshots-to-s3.mjs --delete   also remove each verified copy from MongoDB
// Safe to rerun. Deploy the app with S3_BUCKET set BEFORE using --delete.
import {createHash} from 'node:crypto'
import {createRequire} from 'node:module'
import {s3FromEnv} from '../api/screenshot-store.js'
const {MongoClient,GridFSBucket}=createRequire(new URL('../api/server.js',import.meta.url))('mongodb')
const remove=process.argv.includes('--delete')
const s3=await s3FromEnv()
if(!s3||!process.env.MONGODB_URI)throw Error('Set MONGODB_URI and S3_BUCKET')
const client=await MongoClient.connect(process.env.MONGODB_URI)
const db=client.db(process.env.MONGODB_DB||'breaking_news')
const bucket=new GridFSBucket(db,{bucketName:'screenshots'})
const read=async(stream)=>{const parts=[];for await(const c of stream)parts.push(c);return Buffer.concat(parts)}
const sha=(b)=>createHash('sha256').update(b).digest('hex')
const files=await bucket.find().toArray()
console.log(files.length,'screenshots in MongoDB')
let copied=0,removed=0,failed=0
for(const file of files){
 try{
  const id=String(file._id),original=await read(bucket.openDownloadStream(file._id))
  if(original.length!==file.length)throw Error('incomplete in MongoDB')
  let stored=await s3.get(id)
  if(!stored||sha(await read(stored))!==sha(original)){await s3.put(id,original);stored=await s3.get(id)
   if(!stored||sha(await read(stored))!==sha(original))throw Error('S3 copy does not match');copied++}
  if(remove){await bucket.delete(file._id);removed++}
 }catch(err){failed++;console.error(String(file._id),err.name,err.message);if(failed>=10)break}
}
console.log({copied,removed,failed})
await client.close()
process.exit(failed?1:0)
