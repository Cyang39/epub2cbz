import * as zip from "@zip.js/zip.js";
import { saveAs } from "file-saver";
import { parseXML, dirOfEntry, alignNum, fixPath } from "./util";

type LogFn = (str: string, slot: string) => void;

export async function handleEpub(file: File, id: string, myLog: LogFn) {
  const reader = new zip.ZipReader(new zip.BlobReader(file));
  try {
    return await convertEpub(file, id, myLog, reader);
  } catch (err) {
    console.error(err);
    myLog(`❌ Error: Failed to convert [${file.name}]. Please press F12 to check console.`, id);
    return -1;
  } finally {
    await reader.close();
  }
}

async function convertEpub(file: File, id: string, myLog: LogFn, reader: zip.ZipReader<Blob>) {
  var epubname = file.name.split(".").slice(0, -1).join(".");
  var entries: any[];
  try {
    entries = await reader.getEntries();
  } catch (err) {
    myLog(`❌ Error: [${file.name}] is not a stand epub file.`, id);
    return -1;
  }


  if (!entries.length) {
    myLog(`❌ Error: [${file.name}] is an empty epub file.`, id);
    return -1;
  }


  myLog("Looking into opf file", id);
  var opfFile = entries.find(entry => entry.filename.match(/.+\.opf/i));
  var opfXML;
  try {
    opfXML = await opfFile.getData(new zip.TextWriter());
  } catch (err) {
    if (file.type === "application/epub+zip")
      myLog(`❌ Error: Can't find the .opf file in ${file.name}. If your epub file is ocf/ops, it not support yet.`, id);
    else
      myLog(`❌ Error: [${file.name}] may not be an epub file. Please check it.`, id);
    return -1;
  }
  var opfObj = parseXML(opfXML);
  var opfDir = dirOfEntry(opfFile.filename);
  // fast-xml-parser returns an object instead of an array for a single element.
  var manifestItems: any[] = [].concat(opfObj.package.manifest.item || []);
  var itemRefs: any[] = [].concat(opfObj.package.spine.itemref);
  var pageList = itemRefs.map(a => {
    var href = manifestItems.find(b => b['@_id'] === a['@_idref'])["@_href"];
    return fixPath([opfDir, href].filter(i => i).join("/"));
  });


  myLog("Looking into ncx file", id);
  // NCX 不一定是 .ncx 扩展名（例如本例是 xml/vol.nav），
  // 优先通过 OPF manifest 的 media-type / spine 的 toc 属性定位
  var tocId = opfObj.package.spine?.["@_toc"];
  var ncxItem = manifestItems.find(b => b["@_media-type"] === "application/x-dtbncx+xml")
    || (tocId ? manifestItems.find(b => b["@_id"] === tocId) : undefined);
  var ncxFile = ncxItem
    ? entries.find(entry => entry.filename ===
        fixPath([opfDir, ncxItem["@_href"]].filter(i => i).join("/")))
    : undefined;
  if (!ncxFile) ncxFile = entries.find(entry => entry.filename.match(/.+\.ncx/i));

  var pageList2: string[] = [];
  if (ncxFile) {
    try {
      var ncxPath = ncxFile.filename.split("/").slice(0, -1).join("/");
      var ncxXML = await ncxFile.getData(new zip.TextWriter());
      var ncxObj = parseXML(ncxXML);
      pageList2 = ncxObj?.ncx?.navMap?.navPoint?.map ?
        ncxObj?.ncx?.navMap?.navPoint?.map(i => fixPath([ncxPath, i.content?.["@_src"]].join("/"))) :
        [];
    } catch (err) {
      console.error(err);
      myLog(`⚠️ Can't parse navigation file, using spine order instead.`, id);
    }
  } else {
    myLog(`No navigation (NCX) file found, using spine order.`, id);
  }


  pageList = pageList.length > pageList2.length ? pageList : pageList2;


  myLog("Loading index of [" + file.name + "]...", id);
  var imageList = [];
  try {
    for (var page of pageList) {
      var pageFile = entries.find(entry => entry.filename === page);
      var pageHTML: string = await pageFile.getData(new zip.TextWriter());
      var pagePath = dirOfEntry(pageFile.filename);
      if (pageHTML.indexOf("<img") >= 0) {
        var imagePath = pageHTML.split("<img src=\"")[1]?.split("\"")[0];
        imagePath = [pagePath, imagePath].filter(i => i).join("/");
        imagePath = fixPath(imagePath);
        imageList.push(imagePath);
      }
    }
  } catch (err) {
    myLog(`❌ Error: Failed to get the image list for [${file.name}]. Please press F12 to check console.`, id);
    console.error(err);
    return -1;
  }


  // remove page not include image.
  imageList = imageList.filter(i => i);


  // use a BlobWriter to store with a ZipWriter the zip into a Blob object
  var blobWriter = new zip.BlobWriter("application/x-cbz");
  var writer = new zip.ZipWriter(blobWriter);

  let completed = 0;
  // Finish all reads before closing this book, even if one image fails.
  const results = await Promise.allSettled(imageList.map(async (path, i) => {
    const imgEntry = entries.find(entry => entry.filename === path);
    if (!imgEntry) throw new Error(`Missing image: ${path}`);
    const ext = imgEntry.filename.split(".").pop();
    const imgBlob = await imgEntry.getData(new zip.BlobWriter(`image/${ext.toLocaleLowerCase()}`));
    await writer.add(`${alignNum(i, imageList.length)}.${ext}`, new zip.BlobReader(imgBlob));
    myLog(`Processing [${file.name}]: ${++completed}/${imageList.length}`, id);
  }));
  for (const result of results) {
    if (result.status === "rejected") throw result.reason;
  }
  myLog(`building [${epubname}.cbz], it will auto download after building finish...`, id);
  await writer.close();
  saveAs(await blobWriter.getData(), `${epubname}.cbz`);
}
