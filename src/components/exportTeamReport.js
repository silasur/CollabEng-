import { Document, HeadingLevel, ImageRun, Packer, Paragraph, TextRun } from 'docx'

function textRuns(nodes = []) {
  return nodes.map((node) => {
    const marks = new Set(node.marks?.map(({ type }) => type))
    return new TextRun({
      text: node.text ?? '',
      break: node.type === 'hardBreak' ? 1 : undefined,
      bold: marks.has('bold'),
      italics: marks.has('italic'),
      strike: marks.has('strike'),
      underline: marks.has('underline') ? {} : undefined,
    })
  })
}

async function imageParagraph({ src, alt, width, height }) {
  const match = /^data:image\/(png|jpeg);base64,([A-Za-z0-9+/=]+)$/.exec(src)
  if (!match) return new Paragraph({ text: alt || 'Image unavailable' })
  const [, format, encoded] = match
  const data = Uint8Array.from(atob(encoded), (character) => character.charCodeAt(0))
  const bitmap = await createImageBitmap(new Blob([data], { type: `image/${format}` }))
  const hasSize = Number.isFinite(width) && width > 0 && Number.isFinite(height) && height > 0
  const imageWidth = hasSize ? width : bitmap.width
  const imageHeight = hasSize ? height : bitmap.height
  const scale = Math.min(1, 560 / imageWidth, 640 / imageHeight)
  const transformation = {
    width: Math.max(1, Math.round(imageWidth * scale)),
    height: Math.max(1, Math.round(imageHeight * scale)),
  }
  bitmap.close()
  return new Paragraph({
    children: [new ImageRun({ type: format === 'jpeg' ? 'jpg' : format, data, transformation,
      altText: { title: alt || 'Report image', description: alt || 'Report image', name: alt || 'Report image' } })],
  })
}

async function paragraphs(nodes = [], bulletLevel = null) {
  const result = []
  for (const node of nodes) {
    if (node.type === 'image') {
      result.push(await imageParagraph(node.attrs))
    } else if (node.type === 'bulletList') {
      result.push(...await paragraphs(node.content, Math.min((bulletLevel ?? -1) + 1, 8)))
    } else if (node.type === 'listItem') {
      result.push(...await paragraphs(node.content, bulletLevel))
    } else {
      result.push(new Paragraph({
        heading: node.type === 'heading'
          ? (node.attrs.level === 1 ? HeadingLevel.HEADING_1 : HeadingLevel.HEADING_2)
          : undefined,
        bullet: bulletLevel === null ? undefined : { level: bulletLevel },
        children: textRuns(node.content),
      }))
    }
  }
  return result
}

export async function exportTeamReport(report) {
  const doc = new Document({
    sections: [{ children: await paragraphs(report.content) }],
  })
  return Packer.toBlob(doc)
}

export async function downloadTeamReport(report, name = 'Team report') {
  const file = await exportTeamReport(report)
  const url = URL.createObjectURL(file)
  const link = document.createElement('a')
  link.href = url
  link.download = `${name.replace(/\.docx$/i, '')}.docx`
  link.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}
