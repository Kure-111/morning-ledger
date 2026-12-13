const files = {
  report: "reports/daily_screener_latest.json",
  history: "reports/equity_history.json",
  trades: "reports/trade_history.json",
  account: "positions_elite4.json"
};
const conflict = "更新が競合しました。再読込して記録を確認後、必要なら再入力してください。";

export function github({repo, branch, token}) {
  if (!/^[\w-]+\/[\w.-]+$/.test(repo) || !/^[\w./-]+$/.test(branch) ||
      [...repo.split("/"), ...branch.split("/")].some(s => !s || /^\.+$/.test(s)) || !token)
    throw Error("リポジトリ・ブランチ・トークンを確認してください。");

  async function request(path, method = "GET", body, raw = false) {
    const result = await fetch("https://api.github.com/repos/" + repo + path, {
      method, cache:"no-store", redirect:"error", credentials:"omit", referrerPolicy:"no-referrer",
      headers: {Authorization:"Bearer " + token, Accept:raw ? "application/vnd.github.raw+json" : "application/vnd.github+json",
        "Content-Type":"application/json"},
      body:JSON.stringify(body)
    });
    if (!result.ok) throw Error([409,422].includes(result.status) ? conflict :
      "GitHub " + result.status + " ｜ 接続先・権限・有効期限・ファイルを確認してください。");
    if (result.status !== 204) return result.json();
  }
  async function head() {
    if (!(await request("")).private) throw Error("非公開リポジトリだけに接続できます。");
    return (await request("/git/ref/heads/" + branch)).object.sha;
  }
  async function read() {
    const sha = await head();
    const state = {sha};
    await Promise.all(Object.entries(files).map(async ([key,path]) => {
      state[key] = await request("/contents/" + path + "?ref=" + sha, "GET", undefined, true);
    }));
    if (!Array.isArray(state.account.positions) || !Array.isArray(state.history) ||
        !Array.isArray(state.trades) || !state.report.assets) throw Error("データ形式を確認してください。");
    return state;
  }
  async function save(state, changed) {
    const parent = await head();
    if (parent !== state.sha) throw Error(conflict);
    const base = await request("/git/commits/" + parent);
    const tree = changed.map(k => ({path:files[k],mode:"100644",type:"blob",
      content:JSON.stringify(state[k], null, 2) + "\n"}));
    const created = await request("/git/trees","POST",{base_tree:base.tree.sha, tree});
    const commit = await request("/git/commits","POST",{
      message:"Update account journal", parents:[parent], tree:created.sha});
    await request("/git/refs/heads/" + branch,"PATCH",{sha:commit.sha,force:false});
    state.sha = commit.sha;
  }
  async function run(notify) {
    await head();
    await request("/actions/workflows/daily_screener.yml/dispatches","POST",
      {ref:branch,inputs:{notify_discord:String(notify)}});
  }
  return {read,save,run};
}
