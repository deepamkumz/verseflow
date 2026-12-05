const fs = require('fs');
const path = require('path');

exports.default = async function afterPack(context) {
  if (context.electronPlatformName !== 'win32') return;

  const resedit = await import('resedit');
  const exeName = `${context.packager.appInfo.productFilename}.exe`;
  const exePath = path.join(context.appOutDir, exeName);
  const icoPath = path.resolve(context.packager.projectDir, 'build', 'icon.ico');

  if (!fs.existsSync(exePath) || !fs.existsSync(icoPath)) return;

  const exeData = fs.readFileSync(exePath);
  const exe = resedit.NtExecutable.from(exeData, { ignoreCert: true });
  const res = resedit.NtExecutableResource.from(exe);

  const iconFile = resedit.Data.IconFile.from(fs.readFileSync(icoPath));
  const existingGroups = resedit.Resource.IconGroupEntry.fromEntries(res.entries);
  const iconId = existingGroups.length > 0 ? existingGroups[0].id : 1;
  const lang = existingGroups.length > 0 ? existingGroups[0].lang : 1033;

  resedit.Resource.IconGroupEntry.replaceIconsForResource(
    res.entries,
    iconId,
    lang,
    iconFile.icons.map((item) => item.data)
  );

  res.outputResource(exe);
  const newExe = Buffer.from(exe.generate());
  fs.writeFileSync(exePath, newExe);
  console.log(`Embedded custom VF icon into ${exePath}`);
};
