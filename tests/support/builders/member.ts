export const session = {
  user: {id:'member-a',email:'ana@example.com'}, access_token:'example-access', refresh_token:'example-refresh',
  token_type:'bearer', expires_in:3600, expires_at:Math.floor(Date.now()/1000)+3600,
};
export const member = {
  user_id:session.user.id, email:session.user.email, first_name:'Ana', last_name:'Popescu', goal:'',
  group_status:'none', online:false, schedule:[], history:[], events:[], starts_on:'2026-09-07',
};
