const encoder = new TextEncoder();
async function derive(password,salt) {
  const base=await crypto.subtle.importKey("raw",encoder.encode(password),"PBKDF2",false,["deriveKey"]);
  return crypto.subtle.deriveKey({name:"PBKDF2",hash:"SHA-256",iterations:600000,salt},
    base,{name:"AES-GCM",length:256},false,["encrypt","decrypt"]);
}

export async function seal(data,password) {
  const salt=crypto.getRandomValues(new Uint8Array(16));
  const iv=crypto.getRandomValues(new Uint8Array(12));
  const key=await derive(password,salt);
  const bytes=await crypto.subtle.encrypt({name:"AES-GCM",iv},key,encoder.encode(JSON.stringify(data)));
  return JSON.stringify({salt:[...salt],iv:[...iv],bytes:[...new Uint8Array(bytes)]});
}

export async function unlock(blob,password) {
  try {
    const {salt,iv,bytes}=JSON.parse(blob);
    const key=await derive(password,new Uint8Array(salt));
    const plain=await crypto.subtle.decrypt({name:"AES-GCM",iv:new Uint8Array(iv)},key,new Uint8Array(bytes));
    return JSON.parse(new TextDecoder().decode(plain));
  } catch {
    throw Error("合言葉を確認してください。忘れた場合は接続情報を消去し、再設定できます。");
  }
}
