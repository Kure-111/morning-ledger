const files = {
  forward: "reports/forward_summary.json",
  executions: "reports/execution_log.json",
  report: "reports/daily_screener_latest.json",
  history: "reports/equity_history.json",
  trades: "reports/trade_history.json",
  account: "positions_elite4.json",
  quotes: "reports/quote_log.json"
};
const conflict = "更新が競合しました。再読込して記録を確認後、必要なら再入力してください。";

export async function discover(token) {
  if (!/^github_pat_[A-Za-z0-9_]+$/.test(token)) throw Error("github_pat_ で始まるトークンを最後まで貼り付けてください。");
  const response=await fetch("https://api.github.com/user/repos?visibility=private&per_page=2",{
    headers:{Authorization:"Bearer "+token},cache:"no-store",credentials:"omit",redirect:"error",referrerPolicy:"no-referrer"
  });
  if(!response.ok) throw Error("トークンを確認できません。期限とコピーした内容を確認してください。");
  const repos=await response.json();
  if(repos.length!==1 || !repos[0].private || repos[0].id!==1494561004)
    throw Error("GitHubの「Only select repositories」でノート用の非公開リポジトリ1つだけを選んでください。");
  return {repo:repos[0].full_name,branch:repos[0].default_branch,token};
}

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
    if (!result.ok) throw Object.assign(Error([409,422].includes(result.status) ? conflict :
      "GitHub " + result.status + " ｜ 接続先・権限・有効期限・ファイルを確認してください。"),{status:result.status});
    if (result.status !== 204) return result.json();
  }
  async function head() {
    if (!(await request("")).private) throw Error("非公開リポジトリだけに接続できます。");
    return (await request("/git/ref/heads/" + branch)).object.sha;
  }
  async function read(previous) {
    const sha = await head();
    if (previous?.sha === sha) return previous;
    const state = {sha};
    await Promise.all(Object.entries(files).map(async ([key,path]) => {
      state[key] = await request("/contents/" + path + "?ref=" + sha, "GET", undefined, true).catch(err => {
        if (key === "quotes" && err.status === 404) return [];  // 気配の記録は初回保存まで存在しない
        throw err;
      });
    }));
    if (!Array.isArray(state.account.positions) || !Array.isArray(state.history) ||
        !Array.isArray(state.trades) || !Array.isArray(state.executions) ||
        !Array.isArray(state.quotes) ||
        !Array.isArray(state.forward.books) || !state.report.assets) throw Error("データ形式を確認してください。");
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
  async function latestRun() {
    const data=await request("/actions/workflows/daily_screener.yml/runs?per_page=1&branch="+encodeURIComponent(branch));
    return data.workflow_runs[0];
  }
  return {read,save,run,latestRun};
}
