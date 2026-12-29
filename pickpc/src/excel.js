import { zipSync, strToU8 } from 'fflate'
// Minimal OOXML workbook. User- and feed-controlled fields are inline text, not formulas.
const esc = (v) =>
  String(v).replace(
    /[&<>\x00-\x08\x0b\x0c\x0e-\x1f]/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c] || ''
  )
const head = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
export function sheet(items, total, day) {
  const xml = (s) => strToU8(head + s)
  const uri = 'http://schemas.openxmlformats.org'
  const ns = uri + '/spreadsheetml/2006/main',
    office = uri + '/officeDocument/2006/relationships',
    rels = uri + '/package/2006/relationships'
  const rows = [
    ['品类', '型号', '商品编号', '价格口径', '采购金额（元）', '渠道来源'],
    ...items,
    ['采购合计', '', '', '', total],
    ['报价日期', day, '', '电脑报价网 · 未税渠道参考，非最终售价'],
    ['说明', '已有配件不重复计价；空价不计入总额。购买前请确认零售价与具体版本。'],
  ]
  const line = rows
    .map(
      (r, n) =>
        '<row r="' +
        (n + 1) +
        '" ht="25" customHeight="1">' +
        r
          .map((v, i) => {
            const ref = String.fromCharCode(65 + i) + (n + 1)
            if (n === items.length + 1 && i === 4)
              return '<c r="' + ref + '" s="1"><f>SUM(E2:E' + n + ')</f><v>' + total + '</v></c>'
            if (Number.isFinite(v)) return '<c r="' + ref + '"><v>' + v + '</v></c>'
            return (
              '<c r="' + ref + '" t="inlineStr" s="' + (!n ? 1 : 0) + '"><is><t>' + esc(v) + '</t></is></c>'
            )
          })
          .join('') +
        '</row>'
    )
    .join('')
  return zipSync({
    '[Content_Types].xml': xml(
      '<Types xmlns="' +
        uri +
        '/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>' +
        ['workbook', 'worksheets/sheet1', 'styles']
          .map(
            (t, i) =>
              '<Override PartName="/xl/' +
              t +
              '.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.' +
              ['sheet.main', 'worksheet', 'styles'][i] +
              '+xml"/>'
          )
          .join('') +
        '</Types>'
    ),
    '_rels/.rels': xml(
      '<Relationships xmlns="' +
        rels +
        '"><Relationship Id="rId1" Type="' +
        office +
        '/officeDocument" Target="xl/workbook.xml"/></Relationships>'
    ),
    'xl/workbook.xml': xml(
      '<workbook xmlns="' +
        ns +
        '" xmlns:r="' +
        office +
        '"><sheets><sheet name="装机清单" sheetId="1" r:id="rId1"/></sheets></workbook>'
    ),
    'xl/_rels/workbook.xml.rels': xml(
      '<Relationships xmlns="' +
        rels +
        '"><Relationship Id="rId1" Type="' +
        office +
        '/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="' +
        office +
        '/styles" Target="styles.xml"/></Relationships>'
    ),
    'xl/styles.xml': xml(
      '<styleSheet xmlns="' +
        ns +
        '"><fonts count="2"><font><sz val="11"/><name val="Microsoft YaHei"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Microsoft YaHei"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF205444"/></patternFill></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFill="1" applyFont="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>'
    ),
    'xl/worksheets/sheet1.xml': xml(
      '<worksheet xmlns="' +
        ns +
        '"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" state="frozen"/></sheetView></sheetViews><cols>' +
        [16, 62, 25, 32, 20, 56]
          .map(
            (w, i) => '<col min="' + (i + 1) + '" max="' + (i + 1) + '" width="' + w + '" customWidth="1"/>'
          )
          .join('') +
        '</cols><sheetData>' +
        line +
        '</sheetData></worksheet>'
    ),
  })
}
