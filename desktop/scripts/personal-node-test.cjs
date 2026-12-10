#!/usr/bin/env node
// 拾间节点的断言测试。跑之前要先 npm run build。
//
//   node scripts/personal-node-test.cjs
//
// 节点替拾间AI 的任务在这台电脑上打开网页、读写文件，指令最终来自读过不可信网页的模型。
// 这里守的是它碰不到的那几条边：本机和局域网地址、工作文件夹以外的路径、非文本文件，
// 以及和主站那条连接在断线、换设备、主站更新时的表现。

const assert = require("node:assert/strict");
const path = require("node:path");

const dist = path.join(__dirname, "..", "dist", "electron");
let policy;
let clientModule;
try {
  policy = require(path.join(dist, "personal-node-policy.js"));
  clientModule = require(path.join(dist, "personal-node-client.js"));
} catch (error) {
  console.error("找不到编译产物，请先执行 npm run build。");
  console.error(error.message);
  process.exit(1);
}

const {
  checkNodeUrl, isNodeRequestAllowed, isPrivateAddress, isPrivateHostname, safeNodeFileName, nextFreeFileName,
  tidyPageText, slicePage, tidyLinks, unwrapSearchRedirect, createEventStreamParser, reconnectDelayMs,
  NODE_DOWNLOAD_EXTENSIONS, NODE_BINARY_EXTENSIONS, NODE_WORKSPACE_EXTENSIONS, NODE_MAX_REDIRECTS,
  cleanMime, mimeOfExtension, extensionOfMime, fileNameFromContentDisposition, deriveDownloadName, fetchKindOf,
  checkRedirectHop, refererFor, nodeFeatures, isNodeRef, sensitiveFieldReason, typingModeOf, tidySnapshot,
  addressFromTyped, resolveSystemPath, clipOutput, dangerousCommandReason
} = policy;
const { createNodeClient, NodeActionError } = clientModule;

let passed = 0;
let failed = 0;
const pending = [];

const check = (name, fn) => {
  const report = (error) => {
    failed += 1;
    console.error(`✗ ${name}\n  ${String(error && error.message || error).split("\n")[0]}`);
  };
  try {
    const result = fn();
    if (result && typeof result.then === "function") {
      pending.push(result.then(() => { passed += 1; }, report));
    } else {
      passed += 1;
    }
  } catch (error) {
    report(error);
  }
};

/* ------------------------------------------------------------------ 网址 */

check("地址栏里打的字：像网址的补协议，不像的拿去搜", () => {
  assert.equal(addressFromTyped("  "), "");
  assert.equal(addressFromTyped("https://www.cnki.net/kns"), "https://www.cnki.net/kns");
  assert.equal(addressFromTyped("HTTP://example.com"), "HTTP://example.com");
  assert.equal(addressFromTyped("www.cnki.net"), "https://www.cnki.net");
  assert.equal(addressFromTyped("lib.cpu.edu.cn/search?q=1"), "https://lib.cpu.edu.cn/search?q=1");
  assert.equal(addressFromTyped("example.com:8443/a"), "https://example.com:8443/a");
  assert.equal(addressFromTyped("中国药科大学 图书馆"), `https://cn.bing.com/search?q=${encodeURIComponent("中国药科大学 图书馆")}`);
  assert.equal(addressFromTyped("阿司匹林"), `https://cn.bing.com/search?q=${encodeURIComponent("阿司匹林")}`);
  assert.equal(addressFromTyped("what is 3.14"), `https://cn.bing.com/search?q=${encodeURIComponent("what is 3.14")}`);
  // 别的协议不去猜，原样交出去，由网址检查拒绝
  for (const odd of ["javascript:alert(1)", "file:///C:/Windows/win.ini", "ftp://example.com/a"]) {
    assert.equal(addressFromTyped(odd), odd);
    assert.equal(checkNodeUrl(addressFromTyped(odd), []).ok, false, odd);
  }
  // 补完协议以后内网地址照样过不了检查
  assert.equal(checkNodeUrl(addressFromTyped("192.168.1.1"), []).ok, false);
  assert.equal(checkNodeUrl(addressFromTyped("localhost:3000"), []).ok, false);
});

check("公网网页放行", () => {
  assert.equal(checkNodeUrl("https://www.cnki.net/kns?x=1", ["cputime.cn"]).ok, true);
  assert.equal(checkNodeUrl("http://example.com/", ["cputime.cn"]).ok, true);
  // 任务给的网址卡长度；网页自己跳转的（第三方登录那种一长串参数）放宽，但内网照样拦
  const long = `https://login.example.com/authorize?state=${"a".repeat(3000)}`;
  assert.equal(checkNodeUrl(long, ["cputime.cn"]).ok, false);
  assert.equal(checkNodeUrl(long, ["cputime.cn"], 20_000).ok, true);
  assert.equal(checkNodeUrl(`http://192.168.1.1/?x=${"a".repeat(3000)}`, [], 20_000).ok, false);
});

check("本机、局域网和各种绕法都拦下", () => {
  for (const url of [
    "http://localhost:3000/", "http://127.0.0.1/", "http://192.168.1.1/admin", "http://10.0.0.8/",
    "http://172.20.3.4/", "http://169.254.169.254/latest/meta-data", "http://[::1]/", "http://[fd00::1]/",
    "http://2130706433/", "http://0x7f000001/", "http://router/", "http://nas.local/", "http://printer.lan/",
    "http://100.64.1.1/", "http://[::ffff:127.0.0.1]/"
  ]) {
    assert.equal(checkNodeUrl(url, []).ok, false, url);
  }
});

check("非网页协议、带账号密码的地址、主站自己都不行", () => {
  for (const url of ["file:///C:/Windows/win.ini", "javascript:alert(1)", "chrome://settings", "ftp://example.com/", "not a url", ""]) {
    assert.equal(checkNodeUrl(url, []).ok, false, url);
  }
  assert.equal(checkNodeUrl("https://user:pass@example.com/", []).ok, false);
  assert.equal(checkNodeUrl("https://cputime.cn/forum", ["cputime.cn"]).ok, false);
  assert.equal(checkNodeUrl("https://api.cputime.cn/x", ["cputime.cn"]).ok, false);
  assert.equal(checkNodeUrl(`https://example.com/${"a".repeat(2100)}`, []).ok, false);
});

check("页面里的子请求同样够不到内网", () => {
  assert.equal(isNodeRequestAllowed("https://cdn.example.com/a.js"), true);
  assert.equal(isNodeRequestAllowed("data:text/plain,hi"), true);
  assert.equal(isNodeRequestAllowed("http://192.168.0.1/cgi-bin/reboot"), false);
  assert.equal(isNodeRequestAllowed("ws://localhost:9222/devtools"), false);
  assert.equal(isNodeRequestAllowed("file:///etc/passwd"), false);
});

check("解析结果落在内网段的地址能认出来", () => {
  for (const address of ["127.0.0.1", "10.1.2.3", "192.168.3.4", "172.31.0.1", "::1", "fe80::1", "fd12::1", "::ffff:10.0.0.1"]) {
    assert.equal(isPrivateAddress(address), true, address);
  }
  for (const address of ["8.8.8.8", "172.32.0.1", "2408:8000::1", "220.181.38.148"]) {
    assert.equal(isPrivateAddress(address), false, address);
  }
  assert.equal(isPrivateHostname("www.baidu.com"), false);
});

/* ------------------------------------------------------------------ 文件 */

check("文件名只能是工作文件夹里的文本文件", () => {
  assert.equal(safeNodeFileName("调研报告.md"), "调研报告.md");
  assert.equal(safeNodeFileName("data.CSV"), "data.csv");
  assert.equal(safeNodeFileName("a.b.txt"), "a.b.txt");
  for (const name of [
    "../secret.md", "..\\secret.md", "C:\\Users\\x.txt", "/etc/passwd.txt", "sub/a.md", "run.bat", "a.exe",
    "note", ".md", ".hidden.md", "con.txt", "nul.md", "a.md.", "x<y>.md", "a\u0000.md", "", "a".repeat(90) + ".md",
    "a.lnk", "a.ps1", "a.js"
  ]) {
    assert.equal(safeNodeFileName(name), null, JSON.stringify(name));
  }
});

check("重名时改名而不是覆盖", () => {
  assert.equal(nextFreeFileName("报告.md", new Set()), "报告.md");
  assert.equal(nextFreeFileName("报告.md", new Set(["报告.md"])), "报告 (2).md");
  assert.equal(nextFreeFileName("Report.md", new Set(["report.md", "report (2).md"])), "Report (3).md");
});

/* ------------------------------------------------------------------ 网页 */

check("正文整理和分段读取", () => {
  assert.equal(tidyPageText("  第一段\r\n\r\n\r\n\r\n第二段\t\t 内容 \u00a0 \n"), "第一段\n\n第二段 内容");
  const text = "字".repeat(1000);
  assert.deepEqual(slicePage(text, 0, 300), { text: "字".repeat(300), offset: 0, totalChars: 1000 });
  assert.equal(slicePage(text, 900, 300).text.length, 100);
  assert.equal(slicePage(text, 99999, 300).text, "");
  assert.equal(slicePage(text, -5, 1).text.length, 200);
});

check("搜索结果里包了一层跳转的链接能拆出真实地址", () => {
  const target = "https://www.nature.com/articles/abc?x=1";
  const packed = `a1${Buffer.from(target).toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "")}`;
  assert.equal(unwrapSearchRedirect(`https://www.bing.com/ck/a?!&&p=xyz&u=${packed}&ntb=1`), target);
  assert.equal(unwrapSearchRedirect("https://cn.bing.com/search?q=a"), "https://cn.bing.com/search?q=a");
  assert.equal(unwrapSearchRedirect("https://www.bing.com/ck/a?u=a1!!!"), "https://www.bing.com/ck/a?u=a1!!!");
});

check("链接去重、筛选、限量，丢掉非网页链接", () => {
  const links = tidyLinks([
    { text: " 药学  进展 ", url: "https://a.example.com/1" },
    { text: "重复", url: "https://a.example.com/1#top" },
    { text: "脚本", url: "javascript:void(0)" },
    { text: "", url: "https://a.example.com/empty" },
    { text: "下载", url: "https://b.example.com/file" },
    null, "x"
  ], "", 10);
  assert.deepEqual(links, [
    { text: "药学 进展", url: "https://a.example.com/1" },
    { text: "下载", url: "https://b.example.com/file" }
  ]);
  assert.equal(tidyLinks([{ text: "下载", url: "https://b.example.com/file" }], "药学", 10).length, 0);
  assert.equal(tidyLinks(Array.from({ length: 50 }, (_, i) => ({ text: `第${i}条`, url: `https://x.example.com/${i}` })), "", 5).length, 5);
});

/* ------------------------------------------------------------ 下载和文档 */

check("下载、读文档各有各的类型白名单，文本文件的规矩不变", () => {
  assert.equal(safeNodeFileName("论文.PDF", NODE_DOWNLOAD_EXTENSIONS), "论文.pdf");
  assert.equal(safeNodeFileName("图.webp", NODE_DOWNLOAD_EXTENSIONS), "图.webp");
  assert.equal(safeNodeFileName("讲义.pptx", NODE_BINARY_EXTENSIONS), "讲义.pptx");
  assert.equal(safeNodeFileName("表.xlsx", NODE_BINARY_EXTENSIONS), "表.xlsx");
  assert.equal(safeNodeFileName("旧表.xls", NODE_BINARY_EXTENSIONS), null);
  assert.equal(safeNodeFileName("论文.pdf"), null);
  for (const name of ["a.exe", "a.bat", "a.js", "a.lnk", "../a.pdf", "sub/a.pdf", "C:\\a.pdf", "a.pdf.", "con.pdf", "a.svg", "a.docm"]) {
    assert.equal(safeNodeFileName(name, NODE_DOWNLOAD_EXTENSIONS), null, name);
  }
  for (const extension of ["md", "txt", "csv", "html", "json", "pdf", "docx", "zip", "png"]) {
    assert.ok(NODE_WORKSPACE_EXTENSIONS.includes(extension), extension);
  }
  assert.equal(NODE_WORKSPACE_EXTENSIONS.includes("exe"), false);
});

check("类型和扩展名互相对得上", () => {
  assert.equal(cleanMime("Application/PDF; charset=binary"), "application/pdf");
  assert.equal(cleanMime(undefined), "");
  assert.equal(mimeOfExtension("PDF"), "application/pdf");
  assert.equal(mimeOfExtension("jpeg"), "image/jpeg");
  assert.equal(mimeOfExtension("exe"), "application/octet-stream");
  assert.equal(extensionOfMime("text/csv; charset=utf-8"), "csv");
  assert.equal(extensionOfMime("application/vnd.openxmlformats-officedocument.wordprocessingml.document"), "docx");
  assert.equal(extensionOfMime("application/x-msdownload"), "");
});

check("响应头里的文件名各种写法都认", () => {
  assert.equal(fileNameFromContentDisposition('attachment; filename="report.pdf"'), "report.pdf");
  assert.equal(fileNameFromContentDisposition("attachment; filename=report.pdf"), "report.pdf");
  assert.equal(fileNameFromContentDisposition("attachment; filename*=UTF-8''%E6%8A%A5%E5%91%8A.docx"), "报告.docx");
  assert.equal(fileNameFromContentDisposition("attachment; filename=\"x.pdf\"; filename*=utf-8''%E6%8A%A5%E5%91%8A.pdf"), "报告.pdf");
  assert.equal(fileNameFromContentDisposition("attachment; filename=%E6%8A%A5%E5%91%8A.pdf"), "报告.pdf");
  assert.equal(fileNameFromContentDisposition(`attachment; filename="${Buffer.from("报告.pdf").toString("latin1")}"`), "报告.pdf");
  assert.equal(fileNameFromContentDisposition('attachment; filename="a\\"b.pdf"'), 'a"b.pdf');
  assert.equal(fileNameFromContentDisposition("inline"), "");
  assert.equal(fileNameFromContentDisposition(undefined), "");
});

check("下载存成什么名字：指定的优先，其次响应头，再次网址", () => {
  const named = (source) => {
    const result = deriveDownloadName(source);
    return result.ok ? result.name : `!${result.code}`;
  };
  assert.equal(named({ url: "https://a.example.com/files/paper.pdf", mime: "application/pdf" }), "paper.pdf");
  assert.equal(named({ url: "https://a.example.com/files/%E8%AE%BA%E6%96%87.PDF" }), "论文.pdf");
  assert.equal(named({ url: "https://a.example.com/dl?id=3", contentDisposition: 'attachment; filename="讲义.pptx"' }), "讲义.pptx");
  assert.equal(named({ url: "https://a.example.com/download.php?id=3", mime: "application/pdf" }), "download.pdf");
  assert.equal(named({ url: "https://a.example.com/", mime: "application/pdf" }), "下载.pdf");
  assert.equal(named({ url: "https://a.example.com/x.pdf", name: "我的论文" }), "我的论文.pdf");
  assert.equal(named({ url: "https://a.example.com/x.pdf", name: "我的论文.pdf" }), "我的论文.pdf");
  assert.equal(named({ url: "https://a.example.com/x.pdf", name: "v1.2" }), "v1.2.pdf");
  // 对方给的名字里夹着路径和怪字符：只取最后一段，换掉不合规矩的字符
  assert.equal(named({ url: "https://a.example.com/x", contentDisposition: 'attachment; filename="..\\\\..\\\\evil?.pdf"' }), "evil_.pdf");
  assert.equal(named({ url: "https://a.example.com/x", contentDisposition: 'attachment; filename="/etc/a:b.txt"' }), "a_b.txt");
  assert.equal(named({ url: `https://a.example.com/${"长".repeat(200)}.pdf` }).length <= 80, true);
  assert.equal(named({ url: "https://a.example.com/con.pdf" }), "下载.pdf");
});

check("程序、脚本、不认识的类型和冒充文件的网页都不下载", () => {
  const code = (source) => {
    const result = deriveDownloadName(source);
    return result.ok ? result.name : result.code;
  };
  assert.equal(code({ url: "https://a.example.com/setup.exe", mime: "application/octet-stream" }), "NODE_ACTION_REFUSED");
  assert.equal(code({ url: "https://a.example.com/run.bat", mime: "text/plain" }), "NODE_ACTION_REFUSED");
  assert.equal(code({ url: "https://a.example.com/x.pdf", contentDisposition: 'attachment; filename="a.pdf.exe"' }), "NODE_ACTION_REFUSED");
  assert.equal(code({ url: "https://a.example.com/a.js", mime: "application/pdf" }), "NODE_ACTION_REFUSED");
  assert.equal(code({ url: "https://a.example.com/a.tar.gz", mime: "application/gzip" }), "NODE_ACTION_REFUSED");
  assert.equal(code({ url: "https://a.example.com/blob", mime: "application/octet-stream" }), "NODE_ACTION_REFUSED");
  assert.equal(code({ url: "https://a.example.com/x.exe", name: "论文.pdf", mime: "application/x-msdownload" }), "NODE_ACTION_REFUSED");
  // 说是 PDF，给回来的却是网页（多半是登录页）
  assert.equal(code({ url: "https://a.example.com/paper.pdf", mime: "text/html; charset=utf-8" }), "NODE_ACTION_FAILED");
  assert.equal(code({ url: "https://a.example.com/page", mime: "text/html" }), "page.html");
  for (const name of ["../a.pdf", "sub/a.pdf", "C:\\a.pdf", "a<b>.pdf", "x".repeat(90)]) {
    assert.equal(code({ url: "https://a.example.com/x.pdf", name }), "BAD_FILE_NAME", name);
  }
});

check("取文档只认几种类型，以响应头为准，说不清才看扩展名", () => {
  const kind = (source) => {
    const result = fetchKindOf(source);
    return result.ok ? result.extension : null;
  };
  assert.deepEqual(fetchKindOf({ mime: "application/pdf", url: "https://a.example.com/view?id=1" }),
    { ok: true, extension: "pdf", mime: "application/pdf" });
  assert.equal(kind({ mime: "application/octet-stream", url: "https://a.example.com/a.docx" }), "docx");
  assert.equal(kind({ mime: "application/zip", url: "https://a.example.com/a.pptx" }), "pptx");
  assert.equal(kind({ mime: "", url: "https://a.example.com/x", contentDisposition: 'attachment; filename="a.pdf"' }), "pdf");
  assert.equal(kind({ mime: "text/plain; charset=utf-8", url: "https://a.example.com/readme.md" }), "md");
  assert.equal(kind({ mime: "text/plain", url: "https://a.example.com/notes" }), "txt");
  assert.equal(kind({ mime: "application/json", url: "https://a.example.com/api" }), "json");
  assert.equal(kind({ mime: "text/csv", url: "https://a.example.com/export" }), "csv");
  // 网页、图片、表格、压缩包、程序都不取；网址以 .pdf 结尾但其实是网页的也不取
  assert.equal(kind({ mime: "text/html", url: "https://a.example.com/a.pdf" }), null);
  assert.equal(kind({ mime: "image/png", url: "https://a.example.com/a.png" }), null);
  assert.equal(kind({ mime: "application/vnd.ms-excel", url: "https://a.example.com/a.xls" }), null);
  assert.equal(kind({ mime: "application/zip", url: "https://a.example.com/a.zip" }), null);
  assert.equal(kind({ mime: "application/octet-stream", url: "https://a.example.com/a.exe" }), null);
  assert.equal(kind({ mime: "application/x-msdownload", url: "https://a.example.com/a.pdf" }), null);
});

check("下载途中的每一跳都查：内网、主站、跳太多次都停下", () => {
  assert.deepEqual(checkRedirectHop("https://a.example.com/dl?id=1", "/files/a.pdf", 1, ["cputime.cn"]),
    { ok: true, url: "https://a.example.com/files/a.pdf" });
  assert.equal(checkRedirectHop("https://a.example.com/dl", "https://cdn.example.net/a.pdf", NODE_MAX_REDIRECTS, []).ok, true);
  for (const location of [
    "http://127.0.0.1:8080/a.pdf", "http://192.168.1.1/a.pdf", "http://[::1]/a.pdf", "//localhost/a.pdf",
    "file:///C:/Windows/win.ini", "http://169.254.169.254/latest/meta-data", "https://user:pass@example.com/a.pdf"
  ]) {
    const hop = checkRedirectHop("https://a.example.com/dl", location, 1, []);
    assert.equal(hop.ok, false, location);
    assert.equal(hop.code, "URL_NOT_ALLOWED", location);
  }
  assert.equal(checkRedirectHop("https://a.example.com/dl", "https://cputime.cn/api/x", 1, ["cputime.cn"]).code, "URL_NOT_ALLOWED");
  assert.equal(checkRedirectHop("https://a.example.com/dl", "https://b.example.com/a.pdf", NODE_MAX_REDIRECTS + 1, []).code, "NODE_ACTION_FAILED");
  assert.equal(checkRedirectHop("https://a.example.com/dl", "http://[bad", 1, []).ok, false);
});

check("取文件时带的来源页不比浏览器多给", () => {
  assert.equal(refererFor("https://a.example.com/list?page=2#top", "https://a.example.com/files/a.pdf"), "https://a.example.com/list?page=2");
  assert.equal(refererFor("https://a.example.com/list?page=2", "https://cdn.example.net/a.pdf"), "https://a.example.com/");
  assert.equal(refererFor("https://a.example.com/list", "http://b.example.com/a.pdf"), "");
  assert.equal(refererFor("about:blank", "https://a.example.com/a.pdf"), "");
  assert.equal(refererFor("", "https://a.example.com/a.pdf"), "");
});

/* ------------------------------------------------------------ 操作网页 */

check("关掉“允许操作网页”就不再报会操作", () => {
  assert.deepEqual(nodeFeatures(true), ["browser.read", "files", "browser.act", "files.download", "files.binary", "system.available", "files.patch", "jwxt"]);
  assert.deepEqual(nodeFeatures(false), ["browser.read", "files", "files.download", "files.binary", "system.available", "files.patch", "jwxt"]);
});

/* ------------------------------------------------------------ 完全权限 */

check("完全权限默认不报；开了才报 system，没开只报自己会", () => {
  assert.equal(nodeFeatures(true).includes("system"), false);
  assert.equal(nodeFeatures(true, false).includes("system"), false);
  assert.deepEqual(nodeFeatures(true, true), ["browser.read", "files", "browser.act", "files.download", "files.binary", "system", "files.patch", "system.bg", "jwxt"]);
  assert.deepEqual(nodeFeatures(false, true), ["browser.read", "files", "files.download", "files.binary", "system", "files.patch", "system.bg", "jwxt"]);
});

check("完全权限下的路径：绝对路径原样，~ 是主目录，相对路径落在工作文件夹里", () => {
  const win = (value) => resolveSystemPath(value, "D:\\文档\\拾间AI", "C:\\Users\\me", "win32");
  assert.equal(win("C:\\data\\a.txt"), "C:\\data\\a.txt");
  assert.equal(win("C:/data/../b.txt"), "C:\\b.txt");
  assert.equal(win("~"), "C:\\Users\\me");
  assert.equal(win("~/Desktop/a.md"), "C:\\Users\\me\\Desktop\\a.md");
  assert.equal(win("报告.md"), "D:\\文档\\拾间AI\\报告.md");
  assert.equal(win("sub\\a.py"), "D:\\文档\\拾间AI\\sub\\a.py");
  assert.equal(win('"C:\\Program Files\\a.txt"'), "C:\\Program Files\\a.txt");
  const mac = (value) => resolveSystemPath(value, "/Users/me/Documents/拾间AI", "/Users/me", "darwin");
  assert.equal(mac("/tmp/a.txt"), "/tmp/a.txt");
  assert.equal(mac("~/Desktop"), "/Users/me/Desktop");
  assert.equal(mac("notes/a.md"), "/Users/me/Documents/拾间AI/notes/a.md");
  for (const bad of ["", "   ", null, undefined, 3, {}, "a\nb", "a\0b", "x".repeat(1001)]) assert.equal(win(bad), undefined, String(bad).slice(0, 20));
});

check("输出太长时留开头和结尾", () => {
  assert.deepEqual(clipOutput("abc", 10), { text: "abc", truncated: false });
  const long = `${"a".repeat(500)}${"b".repeat(500)}`;
  const clipped = clipOutput(long, 100);
  assert.equal(clipped.truncated, true);
  assert.ok(clipped.text.startsWith("a".repeat(35)));
  assert.ok(clipped.text.endsWith("b".repeat(65)));
  assert.match(clipped.text, /省略了中间 900 字/u);
});

check("完全权限下也不执行：格式化、关机、删整块盘和系统目录", () => {
  const refused = [
    "format D: /q", "Format-Volume -DriveLetter D", "diskpart /s a.txt", "mkfs.ext4 /dev/sda1", "dd if=/dev/zero of=/dev/sda",
    "shutdown /s /t 0", "Restart-Computer -Force", "sudo reboot", "bcdedit /delete {current}", "vssadmin delete shadows /all",
    "rm -rf /", "rm -rf /*", "sudo rm -rf ~", "rm -rf ~/", "rm -fr $HOME", "cd /tmp && rm -rf /usr",
    "Remove-Item C:\\ -Recurse -Force", "Remove-Item -Recurse -Force C:\\*", "rd /s /q C:\\Windows", "del /s /q C:\\Users",
    'Remove-Item "C:\\Program Files" -Recurse', "Remove-Item $env:USERPROFILE -Recurse", "rmdir /s %USERPROFILE%",
    ":(){ :|:& };:"
  ];
  for (const command of refused) assert.notEqual(dangerousCommandReason(command), "", command);
});

check("平常的命令不拦，包括删具体的文件夹", () => {
  const fine = [
    "dir", "Get-ChildItem -Recurse *.md", "python analyze.py --format json", "git status", "npm install", "pip install pandas",
    "rm -rf ./build", "rm -rf node_modules", "rm -rf /tmp/work-123", "Remove-Item .\\dist -Recurse -Force",
    "Remove-Item C:\\Users\\me\\Desktop\\old -Recurse", "del a.txt", "rd /s /q D:\\work\\tmp", "rm ~/Downloads/a.zip",
    "ffmpeg -i a.mp4 -f mp3 a.mp3", "echo format the report", "Get-Process | Sort-Object CPU", "curl -L -o a.pdf https://example.com/a.pdf",
    "Get-Content C:\\Windows\\System32\\drivers\\etc\\hosts", "ls /etc", "Format-Table -AutoSize", "git commit -m 'halt on error'"
  ];
  for (const command of fine) assert.equal(dangerousCommandReason(command), "", command);
});

check("元素编号只认快照编出来的那种", () => {
  for (const ref of ["e1", "e12", "e200", "e9999"]) assert.equal(isNodeRef(ref), true, ref);
  for (const ref of ["", "e0", "e01", "12", "E1", "e1 ", "e12345", 'e1"],[x="', "e1]", null, undefined, 3, {}]) {
    assert.equal(isNodeRef(ref), false, String(ref));
  }
});

check("密码、验证码、支付信息和文件选择框不代填", () => {
  for (const field of [
    { type: "password" }, { type: "PASSWORD" }, { type: "file" },
    { type: "text", autocomplete: "current-password" }, { type: "text", autocomplete: "new-password" },
    { type: "text", autocomplete: "cc-number" }, { type: "tel", autocomplete: "section-pay CC-CSC" },
    { type: "text", autocomplete: "cc-exp" }, { type: "text", autocomplete: "one-time-code" },
    { type: "number", autocomplete: "One-Time-Code" }
  ]) {
    assert.equal(typeof sensitiveFieldReason(field), "string", JSON.stringify(field));
  }
  for (const field of [
    { type: "text" }, { type: "search", autocomplete: "off" }, { type: "email", autocomplete: "username" },
    { type: "", autocomplete: "" }, {}, { type: "text", autocomplete: "street-address" }
  ]) {
    assert.equal(sensitiveFieldReason(field), null, JSON.stringify(field));
  }
});

check("哪些元素能填字、怎么填", () => {
  assert.equal(typingModeOf({ tag: "INPUT", type: "text" }), "typed");
  assert.equal(typingModeOf({ tag: "INPUT", type: "search" }), "typed");
  assert.equal(typingModeOf({ tag: "input", type: "" }), "typed");
  assert.equal(typingModeOf({ tag: "TEXTAREA", type: "" }), "typed");
  assert.equal(typingModeOf({ tag: "DIV", editable: true }), "typed");
  assert.equal(typingModeOf({ tag: "INPUT", type: "date" }), "direct");
  assert.equal(typingModeOf({ tag: "INPUT", type: "number" }), "direct");
  assert.equal(typingModeOf({ tag: "INPUT", type: "email" }), "direct");
  for (const type of ["checkbox", "radio", "submit", "button", "hidden", "image", "reset"]) {
    assert.equal(typingModeOf({ tag: "INPUT", type }), null, type);
  }
  assert.equal(typingModeOf({ tag: "SELECT", editable: true }), null);
  assert.equal(typingModeOf({ tag: "DIV", editable: false }), null);
  assert.equal(typingModeOf({ tag: "BUTTON" }), null);
});

check("页面交上来的元素清单要再收拾：核对、裁剪、限量，密码的值不往外带", () => {
  const { elements, truncated } = tidySnapshot({
    elements: [
      { ref: "e1", role: "link", name: "  下载\n  全文  ", href: "https://a.example.com/a.pdf" },
      { ref: "e2", role: "textbox", name: "账号", type: "text", value: "zhang" },
      { ref: "e3", role: "textbox", name: "密码", type: "password", value: "hunter2" },
      { ref: "e4", role: "textbox", name: "验证码", type: "text", autocomplete: "one-time-code", value: "123456" },
      { ref: "e5", role: "textbox", name: "卡号", type: "text", autocomplete: "cc-number", value: "4111111111111111" },
      { ref: "e6", role: "checkbox", name: "记住我", type: "checkbox", checked: true },
      { ref: "e7", role: "combobox", name: "省份", value: "江苏", options: ["  江苏 ", "浙江", "", 3] },
      { ref: "e8", role: "weird", name: "x".repeat(300), disabled: true, href: "javascript:alert(1)", extra: { a: 1 } },
      { ref: "e2", role: "button", name: "重复的编号" },
      { ref: "x9", role: "button", name: "编号不对" },
      { ref: 'e9"],[x="', role: "button", name: "想往选择器里塞东西" },
      null, "x", 5
    ],
    more: false
  }, 80);
  assert.equal(truncated, false);
  assert.deepEqual(elements.map((element) => element.ref), ["e1", "e2", "e3", "e4", "e5", "e6", "e7", "e8"]);
  assert.deepEqual(elements[0], { ref: "e1", role: "link", name: "下载 全文", href: "https://a.example.com/a.pdf" });
  assert.deepEqual(elements[1], { ref: "e2", role: "textbox", name: "账号", type: "text", value: "zhang" });
  assert.deepEqual(elements[2], { ref: "e3", role: "textbox", name: "密码", type: "password" });
  assert.equal("value" in elements[3], false);
  assert.equal("value" in elements[4], false);
  assert.equal(JSON.stringify(elements).includes("hunter2"), false);
  assert.equal(JSON.stringify(elements).includes("autocomplete"), false);
  assert.deepEqual(elements[5], { ref: "e6", role: "checkbox", name: "记住我", type: "checkbox", checked: true });
  assert.deepEqual(elements[6].options, ["江苏", "浙江", "3"]);
  assert.deepEqual(elements[7], { ref: "e8", role: "button", name: "x".repeat(80), disabled: true });

  const many = { elements: Array.from({ length: 300 }, (_, index) => ({ ref: `e${index + 1}`, role: "button", name: `第${index}个` })) };
  assert.equal(tidySnapshot(many, undefined).elements.length, 80);
  assert.equal(tidySnapshot(many, undefined).truncated, true);
  assert.equal(tidySnapshot(many, 9999).elements.length, 200);
  assert.equal(tidySnapshot(many, 0).elements.length, 1);
  assert.equal(tidySnapshot({ elements: many.elements.slice(0, 5), more: true }, 80).truncated, true);
  assert.deepEqual(tidySnapshot(null, 10), { elements: [], truncated: false });
  assert.deepEqual(tidySnapshot("oops", 10), { elements: [], truncated: false });
});

/* ---------------------------------------------------------------- 事件流 */

check("分块到达的事件流能拼回完整事件", () => {
  const events = [];
  const feed = createEventStreamParser((event) => events.push(event));
  feed("event: welcome\ndata: {\"heartbeatMs\":");
  feed("20000}\n\nevent: ping\r\ndata: {\"at\":1}\r\n\r\nevent: bad\ndata: {oops\n\n");
  feed("event: command\ndata: {\"id\":\"abcdefgh\"}\n\n");
  assert.deepEqual(events, [
    { event: "welcome", data: { heartbeatMs: 20000 } },
    { event: "ping", data: { at: 1 } },
    { event: "command", data: { id: "abcdefgh" } }
  ]);
});

check("重连等待逐次拉长并封顶", () => {
  const mid = () => 0.5;
  assert.equal(reconnectDelayMs(0, mid), 1000);
  assert.equal(reconnectDelayMs(3, mid), 8000);
  assert.equal(reconnectDelayMs(50, mid), 60000);
  assert.ok(reconnectDelayMs(2, () => 0) >= 3000 && reconnectDelayMs(2, () => 0.999) <= 5000);
});

/* ------------------------------------------------------------------ 连接 */

const sse = (event, data) => `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;

/** 假主站：按脚本应答 /node/stream，记录 /node/result 收到的东西。 */
const fakeSite = (script) => {
  const calls = { streams: [], results: [] };
  let index = 0;
  const fetchImpl = async (url, init) => {
    const body = JSON.parse(init.body);
    if (String(url).endsWith("/api/oauth/node/result")) {
      calls.results.push(body);
      return new Response(JSON.stringify({ data: { accepted: true } }), { status: 200 });
    }
    calls.streams.push({ auth: init.headers.authorization, hello: body });
    const step = script[Math.min(index, script.length - 1)];
    index += 1;
    return step(init.signal);
  };
  return { calls, fetchImpl };
};

const streamOf = (chunks, { hold = false } = {}) => (signal) => {
  const encoder = new TextEncoder();
  return new Response(new ReadableStream({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(encoder.encode(chunk));
      if (!hold) controller.close();
      else signal.addEventListener("abort", () => { try { controller.close(); } catch { /* 已关 */ } });
    }
  }), { status: 200, headers: { "content-type": "text/event-stream" } });
};

const waitFor = async (predicate, label) => {
  for (let i = 0; i < 400; i += 1) {
    if (predicate()) return;
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
  throw new Error(`等不到：${label}`);
};

const hello = () => ({ protocol: 1, nodeId: "node-test-0001", deviceName: "测试机", platform: "win32", appVersion: "0.0.0", features: ["browser.read", "files"] });
const quickSleep = (_ms, signal) => new Promise((resolve) => {
  if (signal.aborted) return resolve();
  const timer = setTimeout(resolve, 5);
  signal.addEventListener("abort", () => { clearTimeout(timer); resolve(); }, { once: true });
});

check("连上后执行指令并交回结果，失败时带上原因", async () => {
  const site = fakeSite([streamOf([
    sse("welcome", { protocol: 1, heartbeatMs: 20000 }),
    sse("command", { id: "cmd-00000001", action: "files.list", input: {}, timeoutMs: 5000 }),
    sse("command", { id: "cmd-00000002", action: "browser.open", input: { url: "http://192.168.1.1/" }, timeoutMs: 5000 })
  ], { hold: true })]);
  const phases = [];
  const client = createNodeClient({
    origin: "https://site.test",
    getToken: async () => "token-1",
    hello,
    execute: async (action) => {
      if (action === "browser.open") throw new NodeActionError("URL_NOT_ALLOWED", "不能打开本机或局域网里的地址");
      return { files: [] };
    },
    onStatus: (status) => phases.push(status.phase),
    fetchImpl: site.fetchImpl,
    sleep: quickSleep
  });
  client.start();
  await waitFor(() => site.calls.results.length === 2, "两条结果");
  client.stop();
  assert.equal(site.calls.streams[0].auth, "Bearer token-1");
  assert.equal(site.calls.streams[0].hello.nodeId, "node-test-0001");
  const byId = Object.fromEntries(site.calls.results.map((result) => [result.id, result]));
  assert.deepEqual(byId["cmd-00000001"], { nodeId: "node-test-0001", id: "cmd-00000001", ok: true, output: { files: [] } });
  assert.equal(byId["cmd-00000002"].ok, false);
  assert.equal(byId["cmd-00000002"].error.code, "URL_NOT_ALLOWED");
  assert.ok(phases.includes("connecting") && phases.includes("online"));
  assert.equal(client.status().phase, "off");
});

check("主站取消的指令会被中止，且不再交结果", async () => {
  let aborted = false;
  const site = fakeSite([streamOf([
    sse("welcome", { heartbeatMs: 20000 }),
    sse("command", { id: "cmd-00000003", action: "browser.open", input: {}, timeoutMs: 60000 }),
    sse("cancel", { id: "cmd-00000003" })
  ], { hold: true })]);
  const client = createNodeClient({
    origin: "https://site.test",
    getToken: async () => "token",
    hello,
    execute: (_action, _input, signal) => new Promise((_resolve, reject) => {
      signal.addEventListener("abort", () => { aborted = true; reject(new NodeActionError("NODE_CANCELLED", "已取消")); });
    }),
    onStatus: () => {},
    fetchImpl: site.fetchImpl,
    sleep: quickSleep
  });
  client.start();
  await waitFor(() => aborted, "指令被中止");
  await new Promise((resolve) => setTimeout(resolve, 30));
  client.stop();
  assert.equal(site.calls.results.length, 0);
});

check("没登录时不连，登录后自动连上", async () => {
  let token = null;
  const site = fakeSite([streamOf([sse("welcome", { heartbeatMs: 20000 })], { hold: true })]);
  const phases = [];
  const client = createNodeClient({
    origin: "https://site.test",
    getToken: async () => token,
    hello,
    execute: async () => ({}),
    onStatus: (status) => phases.push(status.phase),
    fetchImpl: site.fetchImpl,
    sleep: quickSleep
  });
  client.start();
  await waitFor(() => phases.includes("signed-out"), "未登录状态");
  assert.equal(site.calls.streams.length, 0);
  token = "token-2";
  client.poke();
  await waitFor(() => client.status().phase === "online", "登录后连上");
  client.stop();
});

check("被另一台电脑接管后让位，不自动抢回；用户点接管才重连", async () => {
  const site = fakeSite([
    streamOf([sse("welcome", { heartbeatMs: 20000 }), sse("bye", { reason: "replaced" })]),
    streamOf([sse("welcome", { heartbeatMs: 20000 })], { hold: true })
  ]);
  const holdUntilPoke = (_ms, signal) => new Promise((resolve) => {
    if (signal.aborted) return resolve();
    signal.addEventListener("abort", () => resolve(), { once: true });
  });
  const client = createNodeClient({
    origin: "https://site.test",
    getToken: async () => "token",
    hello,
    execute: async () => ({}),
    onStatus: () => {},
    fetchImpl: site.fetchImpl,
    sleep: holdUntilPoke
  });
  client.start();
  await waitFor(() => client.status().phase === "replaced", "让位状态");
  await new Promise((resolve) => setTimeout(resolve, 30));
  assert.equal(site.calls.streams.length, 1);
  client.poke();
  await waitFor(() => client.status().phase === "online", "接管后连上");
  assert.equal(site.calls.streams.length, 2);
  client.stop();
});

check("主站更新时断开后会自己连回去", async () => {
  const site = fakeSite([
    streamOf([sse("welcome", { heartbeatMs: 20000 }), sse("bye", { reason: "restart" })]),
    streamOf([sse("welcome", { heartbeatMs: 20000 })], { hold: true })
  ]);
  const phases = [];
  const client = createNodeClient({
    origin: "https://site.test",
    getToken: async () => "token",
    hello,
    execute: async () => ({}),
    onStatus: (status) => phases.push(status.phase),
    fetchImpl: site.fetchImpl,
    sleep: quickSleep
  });
  client.start();
  await waitFor(() => site.calls.streams.length === 2 && client.status().phase === "online", "重连");
  client.stop();
  assert.ok(phases.includes("retrying"));
});

check("令牌失效、未开放、版本不符各有各的状态", async () => {
  const reply = (status, message) => () => new Response(JSON.stringify({ message }), { status });
  let refreshed = 0;
  const run = async (step) => {
    const site = fakeSite([step]);
    const client = createNodeClient({
      origin: "https://site.test",
      getToken: async () => "token",
      onUnauthorized: () => { refreshed += 1; },
      hello,
      execute: async () => ({}),
      onStatus: () => {},
      fetchImpl: site.fetchImpl,
      sleep: (_ms, signal) => new Promise((resolve) => signal.addEventListener("abort", () => resolve(), { once: true }))
    });
    client.start();
    await waitFor(() => !["off", "connecting"].includes(client.status().phase), "状态落定");
    const status = client.status();
    client.stop();
    return status;
  };
  assert.equal((await run(reply(401, "token 无效"))).phase, "signed-out");
  assert.equal(refreshed, 1);
  const closed = await run(reply(403, "拾间AI 任务暂未开放"));
  assert.equal(closed.phase, "unavailable");
  assert.equal(closed.message, "拾间AI 任务暂未开放");
  assert.equal((await run(reply(400, "桌面端版本和主站对不上，请更新桌面端"))).phase, "outdated");
  assert.equal((await run(reply(502, ""))).phase, "retrying");
});

Promise.all(pending).then(() => {
  console.log(`\n${passed} 项通过，${failed} 项失败。`);
  process.exit(failed === 0 ? 0 : 1);
});
