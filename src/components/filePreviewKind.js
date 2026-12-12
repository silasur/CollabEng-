export function filePreviewKind(file) {
  if (/\.(step|stp|iges|igs|stl|obj)$/i.test(file.name)) return 'cad'
  if (file.type === 'application/pdf' || /\.pdf$/i.test(file.name)) return 'pdf'
  if (file.type.startsWith('image/') || /\.(png|jpe?g|gif|webp|avif|bmp|svg)$/i.test(file.name)) return 'image'
  return null
}
