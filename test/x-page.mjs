// A made-up X: posts that keep coming as you scroll, a reply box, and the real site's strict rules.
export const HEADERS = {
  "content-security-policy": "default-src 'self'; script-src 'self' 'nonce-ok'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; frame-src 'self'; child-src 'self'; object-src 'none'",
  "cross-origin-opener-policy": "same-origin",
};
const POSTS = [
  ["Ana Prado", "@anaprado_x", "I wrote a small compiler in Blood and it builds in a second"],
  ["Tom Hill", "@tomhill_x", "Best sandwich of my life today"],
  ["dax", "@thdxr", "shipping something"],
  ["Mia Sol", "@miasol_x", "My blood test came back fine"],
  ["Leo Park", "@leopark_x", "Reading the docs at blood-lang.org tonight"],
];
export const X = (posts = POSTS) => `<!doctype html><title>Home / X</title><meta name="color-scheme" content="light">
<style nonce=ok>body{margin:0;font:15px system-ui} main{width:600px;margin:auto} article{padding:14px;border-bottom:1px solid #eee;min-height:90px;cursor:pointer}
  header{position:sticky;top:0;height:53px;background:#fffd} [role=group]{display:flex;gap:40px;margin-top:10px} [role=dialog]{position:fixed;inset:100px 25%;background:#fff;border:1px solid #ccc;padding:20px} [contenteditable]{min-height:60px;outline:0}</style>
<header><h2>Home</h2></header><main><div contenteditable="true" data-testid="tweetTextarea_0" aria-label="What is happening?!"></div></main>
<script nonce=ok>
  const POSTS = ${JSON.stringify(posts)};
  const main = document.querySelector("main");
  let n = 0; window.loads = 0; window.opened = 0; window.sent = 0;
  const more = () => {
    loads++;
    for (let k = 0; k < 20; k++, n++) {
      const [name, handle, text] = POSTS[n < POSTS.length ? n : 1];
      const post = document.createElement("article");
      post.dataset.testid = "tweet";
      post.innerHTML = '<div data-testid="User-Name"></div><div data-testid="tweetText"></div><div role="group"><button data-testid="reply">0</button><button data-testid="like">0</button></div>';
      post.children[0].textContent = name + handle + "·2h";
      post.children[1].textContent = text + (n < POSTS.length ? "" : " " + n);
      post.onclick = () => { opened++; };
      post.querySelector("[data-testid=reply]").onclick = (e) => {
        e.stopPropagation();
        setTimeout(() => {
          const box = document.createElement("div");
          box.setAttribute("role", "dialog");
          box.innerHTML = '<div contenteditable="true" data-testid="tweetTextarea_0"></div><button data-testid="tweetButton">Post</button>';
          box.querySelector("[data-testid=tweetButton]").onclick = () => { sent++; };
          document.body.append(box);
        }, 300);
      };
      main.append(post);
    }
  };
  setTimeout(more, 60);
  let soon = 0;
  setInterval(() => { if (document.documentElement.scrollHeight - scrollY - innerHeight < 1200) more(); }, 80);
</script>`;
