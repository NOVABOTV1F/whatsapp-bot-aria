import { cleanStaleMedia } from '../src/storage-maintenance.js';
const apply=process.argv.slice(2).includes('--apply');
if(process.argv.slice(2).some(arg=>arg!=='--apply')){console.error('Pemakaian: npm run clean:media [-- --apply]');process.exitCode=2;}
else try{
 const result=await cleanStaleMedia({apply});
 const mb=value=>(value/1024/1024).toFixed(1);
 if(apply)console.log(`Selesai: ${result.filesDeleted} file sementara lama dihapus (${mb(result.deletedBytes)} MB). ${result.keptRecentFiles} file terbaru dipertahankan.`);
 else console.log(`DRY-RUN: ${result.candidateFiles} file sementara berumur ≥1 jam dapat dibersihkan (${mb(result.candidateBytes)} MB). ${result.keptRecentFiles} file terbaru dipertahankan. Jalankan npm run clean:media -- --apply untuk menghapus.`);
}catch(error){console.error(`Pembersihan media gagal: ${error.message}`);process.exitCode=1;}
