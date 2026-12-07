// Run after the SQL migration: node --env-file=.env.local scripts/migrate-template-registry.cjs
const fs=require('node:fs');
const {createClient}=require('@supabase/supabase-js');
(async()=>{
 let url=process.env.NEXT_PUBLIC_SUPABASE_URL;
 if(!url || !process.env.SUPABASE_SERVICE_ROLE_KEY) throw new Error('Server database configuration required');
 if(!url.startsWith('http')) url=`https://${url}.supabase.co`;
 const templates=JSON.parse(fs.readFileSync('.nbos-templates.json','utf8'));
 if(!Array.isArray(templates) || !templates.length || templates.some(t=>!t.id || !t.category)) throw new Error('Invalid legacy template registry');
 const db=createClient(url,process.env.SUPABASE_SERVICE_ROLE_KEY,{auth:{persistSession:false}});
 const {error}=await db.from('document_template_registry').insert({id:'default',templates});
 if(error) throw new Error('Migration failed or registry already exists; existing templates were not overwritten');
 console.log(`Migrated ${templates.length} templates, preserving IDs and defaults`);
})().catch(error=>{console.error(error.message);process.exitCode=1});
