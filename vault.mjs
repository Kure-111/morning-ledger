const encoder = new TextEncoder();
async function derive(password,salt) {
  const base=await crypto.subtle.importKey("raw",encoder.encode(password),"PBKDF2",false,["deriveKey"]);
  return crypto.subtle.deriveKey({name:"PBKDF2",hash:"SHA-256",iterations:600000,salt},
    base,{name:"AES-GCM",length:256},false,["encrypt","decrypt"]);
}

const random = size=>crypto.getRandomValues(new Uint8Array(size));
async function deviceKey(id,salt) {
  const credential=await navigator.credentials.get({publicKey:{
    challenge:random(32),userVerification:"required",allowCredentials:[{type:"public-key",id}],
    extensions:{prf:{eval:{first:salt}}}
  }});
  const secret=credential.getClientExtensionResults().prf?.results?.first;
  if(!secret) throw Error("この端末はパスキーによる暗号化に対応していません。");
  return crypto.subtle.importKey("raw",secret,"AES-GCM",false,["encrypt","decrypt"]);
}

export async function seal(data) {
  const salt=random(32),iv=random(12);
  const credential=await navigator.credentials.create({publicKey:{
    challenge:random(32),rp:{name:"朝の取引ノート"},
    user:{id:random(32),name:"Morning Ledger",displayName:"朝の取引ノート"},
    pubKeyCredParams:[{type:"public-key",alg:-7},{type:"public-key",alg:-257}],
    authenticatorSelection:{residentKey:"required",userVerification:"required",authenticatorAttachment:"platform"},
    extensions:{prf:{}}
  }});
  if(!credential.getClientExtensionResults().prf?.enabled)
    throw Error("この端末では暗号化保存ができません。次回もトークンで開いてください。");
  const id=new Uint8Array(credential.rawId);
  const key=await deviceKey(id,salt);
  const bytes=await crypto.subtle.encrypt({name:"AES-GCM",iv},key,encoder.encode(JSON.stringify(data)));
  return JSON.stringify({id:[...id],salt:[...salt],iv:[...iv],bytes:[...new Uint8Array(bytes)]});
}

export async function unlock(blob,password) {
  try {
    const {salt,iv,bytes,id}=JSON.parse(blob);
    const key=id?await deviceKey(new Uint8Array(id),new Uint8Array(salt)):await derive(password,new Uint8Array(salt));
    const plain=await crypto.subtle.decrypt({name:"AES-GCM",iv:new Uint8Array(iv)},key,new Uint8Array(bytes));
    return JSON.parse(new TextDecoder().decode(plain));
  } catch {
    throw Error("解除できませんでした。もう一度試すか、トークンで開いてください。");
  }
}
