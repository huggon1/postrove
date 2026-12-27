// Fictional sources and reference renderings, never captured account data.
export const readingCases = [
  {
    id: "X01",
    url: "https://x.com/sample/status/1234567890",
    title: "导出时间的更正",
    input:
      "> Lee: Twice as fast every time.\n\nI only timed export. It took 40 seconds before and 30 seconds now.\n\nEdit: I used different files. We can't compare those two runs.",
    reading:
      "> Lee 说，每次都能快一倍。\n\n我只测了导出。之前用了 40 秒，这次是 30 秒。\n\n补充一下，两次用的文件不同，没法直接比。",
    intro: "作者只测了导出，后来又说明两次用的文件不同，不能据此判断提速幅度。",
    check: "引用归 Lee，作者没有认可翻倍的说法。",
  },
  {
    id: "X02",
    url: "https://x.com/sample/status/2234567890",
    title: "周五还是周一",
    input: "Friday for the pilot only. Monday is tentative.",
    reading: "周五只对试点组开放，周一还没定。",
    intro: "周五只对试点组开放，周一还没定。",
    check: "一行读完，不重复摘要，也不把计划写成承诺。",
  },
  {
    id: "R02",
    url: "https://www.reddit.com/r/sample/comments/abc123/_/def456/",
    title: "离线时能不能复制草稿？",
    input:
      "**Mira**\n\nOnly offline. Once connected, I compare both drafts first so I won't overwrite edits.\n\n> Jules: Could I copy the draft by hand?",
    reading:
      "**Mira**\n\n只有离线时我才这样做。联网后我会先对照两份草稿，以免覆盖已经改过的内容。\n\n> Jules 问，能手动复制草稿吗？",
    intro: "Mira 只在离线时手动复制草稿，联网后先核对两个版本，以免覆盖修改。",
    check: "目标回复优先，父评论是提问，不能写成社区共识。",
  },
  {
    id: "R03",
    url: "https://www.reddit.com/r/sample/comments/bcd234/",
    title: "备份失败后发生了什么",
    input:
      "I thought the export had failed.\n\nUpdate: I had selected the wrong folder. Nothing was lost.",
    reading: "我还以为导出失败了。\n\n后来发现是我选错了文件夹，东西都还在。",
    intro: "发帖人最初以为导出失败，后来确认是选错了文件夹，文件没有丢失。",
    check: "保留认知变化，未将猜测写成故障。",
  },
  {
    id: "G02",
    url: "https://github.com/sample/preview",
    title: "Preview",
    input:
      "# Preview\n\nRun `--dry-run` before export.\n\n```sh\nnode preview.mjs --dry-run\n```\n\n| Mode | Wait |\n| --- | --- |\n| Preview | 20 ms |\n| Export | 200 ms |",
    reading:
      "# Preview\n\n导出前先用 `--dry-run` 预览。\n\n```sh\nnode preview.mjs --dry-run\n```\n\n| 模式 | 等待时间 |\n| --- | --- |\n| 预览 | 20 毫秒 |\n| 导出 | 200 毫秒 |",
    intro: "这条命令能在导出前预览结果。预览等 20 毫秒，实际导出等 200 毫秒。",
    check: "命令可直接复制，参数、表格行列和单位对应。",
  },
  {
    id: "G03",
    url: "https://github.com/sample/preview/issues/32",
    title: "保存时偶发停顿",
    input:
      "**Reporter**: The delay only occurs on battery power.\n\n**Maintainer**: I cannot reproduce it yet.",
    reading:
      "**报告者**说，只有使用电池时才会卡顿。\n\n**维护者**说，我暂时没能复现。",
    intro: "报告者只在电池供电时遇到卡顿，维护者暂未复现。",
    check: "仓库里的讨论走普通网页，不套用项目介绍。",
  },
  {
    id: "W05",
    url: "https://journal.example.test/articles/glass",
    title: "一次温室记录",
    input:
      "We recorded a 2.5 °C difference at noon. We did not measure at night.\n\n[Field notes](https://journal.example.test/notes)",
    reading:
      "中午我们测到的温差是 2.5 °C。夜里没测。\n\n[现场记录](https://journal.example.test/notes)",
    intro: "这次测得的 2.5 °C 温差只代表中午，夜间没有测量。",
    check: "保留温度、时间和未测条件，链接不重写。",
  },
  {
    id: "W06",
    url: "https://help.example.test/guide#restore",
    title: "恢复未提交的草稿",
    input:
      "## Before you start\n\nDo not close the tab.\n\n1. Open History.\n2. Select a version.\n3. Preview it before restoring.",
    reading:
      "## 开始之前\n\n先别关掉标签页。\n\n1. 打开历史记录。\n2. 选定版本。\n3. 先预览，再恢复。",
    intro: "恢复草稿前要保留当前标签页，先从历史记录里选好版本并预览。",
    check: "前置条件和操作顺序完整。",
  },
  {
    id: "N01",
    url: "https://www.xiaohongshu.com/explore/fictionalwalk",
    title: "雨天怎么走到河边",
    input:
      "我周六走了一趟，北门临时封了，改从西门进。沿河走到第二座桥再左转。\n\n别跟我一样，看到第一座桥就拐了。",
    reading:
      "我周六走了一趟，北门临时封了，改从西门进。沿河走到第二座桥再左转。\n\n别跟我一样，看到第一座桥就拐了。",
    intro: "作者周六遇到北门临时关闭，从西门进去后沿河走到第二座桥才左转。",
    check: "保留第一人称、临时关闭和容易走错的地方。",
  },
  {
    id: "N02",
    url: "https://www.xiaohongshu.com/explore/fictionalbake",
    title: "小烤箱试做",
    input: "我的小烤箱用 160°C 烤了 18 分钟，边已经有点焦。换大烤箱我还没试。",
    reading:
      "我的小烤箱用 160°C 烤了 18 分钟，边已经有点焦。换大烤箱我还没试。",
    intro: "作者的小烤箱在 160°C 烤了 18 分钟，边缘已有点焦，大烤箱还没试过。",
    check: "个人记录不能转成通用推荐。",
  },
] as const;
