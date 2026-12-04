/** Files on the clipboard (a copied screenshot), named so the file list reads clearly. */
export function clipboardFiles(data: DataTransfer | null): File[] {
  if (!data) return [];
  const stamp = new Date().toISOString().slice(11, 19).replace(/:/g, '');
  return Array.from(data.files).map((f, i) => {
    const generic = !f.name || /^image\.(png|jpe?g|gif|webp)$/i.test(f.name);
    if (!generic) return f;
    const ext = (f.type.split('/')[1] ?? 'png').replace('jpeg', 'jpg');
    return new File([f], `pasted-screenshot-${stamp}${i ? `-${i + 1}` : ''}.${ext}`, {
      type: f.type,
    });
  });
}
