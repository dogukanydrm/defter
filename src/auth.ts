export async function authRequest<T={userId:string;username:string}>(url: string,path: string,body?: unknown) {
  const response=await fetch(url.replace(/\/$/,'')+'/api/v1/auth/'+path,{
    method:body ? 'POST':'GET',credentials:'include',cache:'no-store',signal:AbortSignal.timeout(15000),
    headers:body ? {'Content-Type':'application/json','X-Defter-CSRF':'1'} : {},body:body ? JSON.stringify(body) : undefined,
  });
  if(!response.ok)throw new Error(response.status===429 ? 'Çok fazla deneme. 15 dakika sonra tekrar dene.' : response.status===401 ? 'Kullanıcı adı veya parola hatalı; oturumun sona ermiş de olabilir.' : 'Bağlantı kurulamadı. Yerel notların korunuyor.');
  return response.json() as Promise<T>;
}
