## What x.com is made of

X changes, so if one of these finds nothing, ask them for the page ("Save this page for my AI").

| What | Selector |
|---|---|
| A post, anywhere (use it as `watch`) | `article[data-testid=tweet]` |
| Its text | `[data-testid=tweetText]` (the first is the post, a second is the quoted one) |
| Name and @handle | `[data-testid=User-Name]`, whose text is like `Ana Prado@ana·2h` |
| "Ana reposted", "Pinned" | `[data-testid=socialContext]` |
| Its address | `a[href*="/status/"]` |
| A photo, a video, a link card | `[data-testid=tweetPhoto]`, `[data-testid=videoPlayer]`, `[data-testid="card.wrapper"]` |
| The row of buttons | `[role=group]` |
| Reply, repost, like, bookmark | `[data-testid=reply]`, `[data-testid=retweet]`, `[data-testid=like]`, `[data-testid=bookmark]` |
| An ad | Its text ends in "Ad" on a line of its own, and nothing marks it well. `[data-testid=placementTracking]` is in ordinary videos too |
| The box to write in, after pressing Reply | `[role=dialog] [data-testid=tweetTextarea_0]`, on the page and not in the post. Without the `[role=dialog]` it's the "What's happening?" box at the top of the feed |
| The right column | `[data-testid=sidebarColumn]` |

- The home feed is `x.com/home`. With `x.com`, an edit works on profiles, search and single posts too.
- "Only show X" can leave the feed almost empty, because it only hides. Tell them, and that a page with a "Keep looking" button gets more. An X search (`https://x.com/search?q=...&f=live`) finds much more than the feed has.
- Search by handle with the `@`: `edit.mentions(post.text_of("[data-testid=User-Name]"), "@someone")`.
- X closes accounts that post, reply, like or follow by themselves. Fill things in and let the person press the last button.
