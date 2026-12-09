import { showToast } from '../../utils/security.js?v=20261209_v32';

const escapeHtml = (val) => {
  return String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
};

let lastExportTime = 0;

const cleanCellText = (val) => {
  if (val == null) return '';
  if (typeof val === 'object' && val.html) {
    if (typeof document !== 'undefined') {
      const d = document.createElement('div');
      d.innerHTML = val.html;
      return d.textContent.trim();
    }
    return String(val.html).replace(/<[^>]*>/g, '').trim();
  }
  return String(val).trim();
};

export function exportTableToExcel(columns, rows, filenamePrefix = 'export', title = 'Report') {
  if (Date.now() - lastExportTime < 800) return;
  lastExportTime = Date.now();

  if (!rows || !rows.length) {
    showToast('No matching records to export.', 'warning');
    return;
  }

  const cleanCols = columns.map(cleanCellText);
  const cleanRows = rows.map(r => Array.isArray(r) ? r.map(cleanCellText) : []);

  const dateStr = new Date().toISOString().slice(0, 10);
  const filename = `${filenamePrefix}-${dateStr}.xls`;

  const escapeXml = (val) => {
    return String(val ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&apos;');
  };

  // Build compact, snug Excel XML Spreadsheet
  let xml = '<?xml version="1.0"?>\n';
  xml += '<?mso-application progid="Excel.Sheet"?>\n';
  xml += '<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet"\n';
  xml += ' xmlns:o="urn:schemas-microsoft-com:office:office"\n';
  xml += ' xmlns:x="urn:schemas-microsoft-com:office:excel"\n';
  xml += ' xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet"\n';
  xml += ' xmlns:html="http://www.w3.org/TR/REC-html40">\n';
  xml += ' <Styles>\n';
  xml += '  <Style ss:ID="Default" ss:Name="Normal">\n';
  xml += '   <Alignment ss:Vertical="Center"/>\n';
  xml += '   <Borders/>\n';
  xml += '   <Font ss:FontName="Calibri" x:Family="Swiss" ss:Size="9.5" ss:Color="#000000"/>\n';
  xml += '  </Style>\n';
  xml += '  <Style ss:ID="HeaderStyle">\n';
  xml += '   <Alignment ss:Horizontal="Center" ss:Vertical="Center" ss:WrapText="1"/>\n';
  xml += '   <Borders>\n';
  xml += '    <Border ss:Position="Bottom" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#CBD5E1"/>\n';
  xml += '    <Border ss:Position="Left" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#CBD5E1"/>\n';
  xml += '    <Border ss:Position="Right" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#CBD5E1"/>\n';
  xml += '    <Border ss:Position="Top" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#CBD5E1"/>\n';
  xml += '   </Borders>\n';
  xml += '   <Font ss:FontName="Calibri" x:Family="Swiss" ss:Size="10" ss:Color="#FFFFFF" ss:Bold="1"/>\n';
  xml += '   <Interior ss:Color="#1E293B" ss:Pattern="Solid"/>\n';
  xml += '  </Style>\n';
  xml += '  <Style ss:ID="DataStyle">\n';
  xml += '   <Alignment ss:Vertical="Center" ss:WrapText="1"/>\n';
  xml += '   <Borders>\n';
  xml += '    <Border ss:Position="Bottom" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#E2E8F0"/>\n';
  xml += '    <Border ss:Position="Left" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#E2E8F0"/>\n';
  xml += '    <Border ss:Position="Right" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#E2E8F0"/>\n';
  xml += '    <Border ss:Position="Top" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#E2E8F0"/>\n';
  xml += '   </Borders>\n';
  xml += '   <Font ss:FontName="Calibri" x:Family="Swiss" ss:Size="9.5" ss:Color="#1E293B"/>\n';
  xml += '  </Style>\n';
  xml += ' </Styles>\n';
  xml += ` <Worksheet ss:Name="${escapeXml(title.slice(0, 31))}">\n`;
  xml += '  <Table>\n';

  // Calculate snug, compact column widths based on actual character lengths
  cleanCols.forEach((col, cIdx) => {
    let maxLen = String(col || '').length;
    cleanRows.forEach(r => {
      const valLen = String(r[cIdx] || '').length;
      if (valLen > maxLen) maxLen = valLen;
    });
    const colWidth = Math.min(Math.max(maxLen * 6.2 + 10, 55), 240);
    xml += `   <Column ss:Width="${Math.round(colWidth)}"/>\n`;
  });

  // Header Row (Compact Height 22)
  xml += '   <Row ss:Height="22">\n';
  cleanCols.forEach(col => {
    xml += `    <Cell ss:StyleID="HeaderStyle"><Data ss:Type="String">${escapeXml(col)}</Data></Cell>\n`;
  });
  xml += '   </Row>\n';

  // Data Rows (Compact Height 18)
  cleanRows.forEach(row => {
    xml += '   <Row ss:Height="18">\n';
    row.forEach(val => {
      const isNum = typeof val === 'number' || (typeof val === 'string' && /^-?\d+(\.\d+)?$/.test(val.trim()));
      const dataType = isNum ? 'Number' : 'String';
      const cellVal = isNum ? val.toString().trim() : escapeXml(val);
      xml += `    <Cell ss:StyleID="DataStyle"><Data ss:Type="${dataType}">${cellVal}</Data></Cell>\n`;
    });
    xml += '   </Row>\n';
  });

  xml += '  </Table>\n';
  xml += ' </Worksheet>\n';
  xml += '</Workbook>\n';

  const blob = new Blob([xml], { type: 'application/vnd.ms-excel;charset=utf-8;' });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  if (typeof link.setAttribute === 'function') {
    link.setAttribute('download', filename);
  }
  link.download = filename;
  if (typeof document !== 'undefined' && document.body?.appendChild) {
    document.body.appendChild(link);
    if (typeof link.click === 'function') link.click();
    if (document.body.contains ? document.body.contains(link) : true) {
      try { document.body.removeChild(link); } catch (e) {}
    }
  }
  if (typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') {
    setTimeout(() => {
      try { URL.revokeObjectURL(link.href); } catch (e) {}
    }, 1000);
  }

  showToast(`Exported ${cleanRows.length} rows to ${filename}`, 'success');
}

export function exportTableToPDF(columns, rows, filenamePrefix = 'report', title = 'Official Report') {
  if (Date.now() - lastExportTime < 800) return;
  lastExportTime = Date.now();

  if (!rows || !rows.length) {
    showToast('No matching records to export.', 'warning');
    return;
  }

  const cleanCols = columns.map(cleanCellText);
  const cleanRows = rows.map(r => Array.isArray(r) ? r.map(cleanCellText) : []);

  const dateStr = new Date().toISOString().slice(0, 10);
  const filename = `${filenamePrefix}-${dateStr}.pdf`;

  const jspdfModule = (typeof window !== 'undefined' && window.jspdf?.jsPDF) || (typeof jsPDF !== 'undefined' ? jsPDF : null);
  if (jspdfModule) {
    try {
      const doc = new jspdfModule({
        orientation: cleanCols.length > 5 ? 'landscape' : 'portrait',
        unit: 'mm',
        format: 'a4'
      });

      const pageWidth = doc.internal.pageSize.getWidth();
      const pageHeight = doc.internal.pageSize.getHeight();

      // DepEd & School Title Header
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.5);
      doc.setTextColor(100, 116, 139);
      doc.text('REPUBLIC OF THE PHILIPPINES - DEPARTMENT OF EDUCATION', pageWidth / 2, 12, { align: 'center' });

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(14);
      doc.setTextColor(24, 47, 76);
      doc.text('TAGOLOAN SENIOR HIGH SCHOOL', pageWidth / 2, 18, { align: 'center' });

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9.5);
      doc.setTextColor(71, 85, 105);
      doc.text('Work Immersion Management Portal - Official Admin Report', pageWidth / 2, 23, { align: 'center' });

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(11);
      doc.setTextColor(15, 23, 42);
      doc.text(title.toUpperCase(), pageWidth / 2, 30, { align: 'center' });

      // Metadata line
      const now = new Date();
      const dateFormatted = now.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
      const timeFormatted = now.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8);
      doc.setTextColor(100, 116, 139);
      doc.text(`Generated: ${dateFormatted} at ${timeFormatted}  |  Total Records: ${cleanRows.length} entries  |  Official DepEd Record`, pageWidth / 2, 35, { align: 'center' });

      // Divider line
      doc.setDrawColor(24, 47, 76);
      doc.setLineWidth(0.4);
      doc.line(14, 38, pageWidth - 14, 38);

      // AutoTable
      if (typeof doc.autoTable === 'function') {
        doc.autoTable({
          head: [cleanCols],
          body: cleanRows,
          startY: 42,
          margin: { left: 14, right: 14, bottom: 25 },
          theme: 'grid',
          headStyles: {
            fillColor: [24, 47, 76],
            textColor: [255, 255, 255],
            fontStyle: 'bold',
            fontSize: 8.5,
            halign: 'left',
            cellPadding: 2.5
          },
          bodyStyles: {
            fontSize: 8,
            textColor: [30, 41, 59],
            cellPadding: 2.2
          },
          alternateRowStyles: {
            fillColor: [248, 250, 252]
          },
          didDrawPage: function (data) {
            const pageCount = doc.internal.getNumberOfPages();
            doc.setFontSize(8);
            doc.setTextColor(148, 163, 184);
            doc.text(
              `Page ${doc.internal.getCurrentPageInfo().pageNumber} of ${pageCount} - Tagoloan Senior High School Work Immersion Portal`,
              data.settings.margin.left,
              pageHeight - 8
            );
          }
        });

        doc.save(filename);
        showToast(`PDF downloaded: ${filename} (${cleanRows.length} records)`, 'success');
        return;
      }
    } catch (e) {
      console.warn('Direct jsPDF generation error, falling back to print dialog:', e);
    }
  }

  printTableReport(cleanCols, cleanRows, filenamePrefix, title);
}

export function printTableReport(columns, rows, filenamePrefix = 'report', title = 'Report') {
  if (!rows || !rows.length) {
    showToast('No matching records to print.', 'warning');
    return;
  }

  const cleanCols = columns.map(cleanCellText);
  const cleanRows = rows.map(r => Array.isArray(r) ? r.map(cleanCellText) : []);

  const now = new Date();
  const dateFormatted = now.toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });
  const timeFormatted = now.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });

  let printDiv = typeof document !== 'undefined' ? document.getElementById('adminPrintArea') : null;
  if (!printDiv && typeof document !== 'undefined') {
    printDiv = document.createElement('div');
    printDiv.id = 'adminPrintArea';
    document.body.appendChild(printDiv);
  }

  const rowsHtml = cleanRows.map((row, rIdx) => `
    <tr style="background: ${rIdx % 2 === 0 ? '#ffffff' : '#f8fafc'};">
      <td style="padding: 7px 10px; border: 1px solid #cbd5e1; font-size: 13px; text-align: center; color: #64748b; font-weight: 600;">${rIdx + 1}</td>
      ${row.map(cell => `<td style="padding: 7px 12px; border: 1px solid #cbd5e1; font-size: 13.5px; color: #1e293b; line-height: 1.35;">${escapeHtml(cell)}</td>`).join('')}
    </tr>
  `).join('');

  if (printDiv) {
    printDiv.innerHTML = `
      <div class="print-official-header" style="text-align: center; margin-bottom: 16px; border-bottom: 2px solid #182f4c; padding-bottom: 12px;">
        <div style="font-size: 13px; font-weight: 700; text-transform: uppercase; color: #64748b; letter-spacing: 0.05em;">Republic of the Philippines &bull; Department of Education</div>
        <div style="font-size: 16px; font-weight: 800; color: #182f4c; margin: 3px 0;">TAGOLOAN SENIOR HIGH SCHOOL</div>
        <div style="font-size: 13.5px; color: #475569; font-weight: 600;">Work Immersion Management Portal — Official Admin Report</div>
        <div style="font-size: 15.5px; font-weight: 700; color: #0f172a; margin-top: 10px; text-transform: uppercase;">${escapeHtml(title)}</div>
        <div style="display: flex; justify-content: space-between; font-size: 12.5px; color: #64748b; margin-top: 8px;">
          <span><strong>Generated:</strong> ${dateFormatted} at ${timeFormatted}</span>
          <span><strong>Total Records:</strong> ${cleanRows.length} entries</span>
          <span><strong>System Status:</strong> Official DepEd Verified</span>
        </div>
      </div>
      
      <table style="width: 100%; border-collapse: collapse; margin-top: 10px; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;">
        <thead>
          <tr style="background: #182f4c; color: #ffffff;">
            <th style="padding: 8px; border: 1px solid #182f4c; font-size: 13px; text-transform: uppercase; width: 35px; text-align: center;">#</th>
            ${cleanCols.map(col => `<th style="padding: 8px 12px; border: 1px solid #182f4c; font-size: 13px; text-transform: uppercase; text-align: left; letter-spacing: 0.03em;">${escapeHtml(col)}</th>`).join('')}
          </thead>
        <tbody>
          ${rowsHtml}
        </tbody>
      </table>
      
      <div style="display: flex; justify-content: space-between; margin-top: 40px; page-break-inside: avoid; font-family: sans-serif;">
        <div style="text-align: center; width: 200px;">
          <div style="border-bottom: 1px solid #000; height: 35px; margin-bottom: 4px;"></div>
          <span style="font-size: 13px; font-weight: 700; color: #1e293b; display: block;">Prepared By</span>
          <span style="font-size: 12px; color: #64748b;">System Administrator</span>
        </div>
        <div style="text-align: center; width: 200px;">
          <div style="border-bottom: 1px solid #000; height: 35px; margin-bottom: 4px;"></div>
          <span style="font-size: 13px; font-weight: 700; color: #1e293b; display: block;">Verified By</span>
          <span style="font-size: 12px; color: #64748b;">Immersion Coordinator</span>
        </div>
        <div style="text-align: center; width: 200px;">
          <div style="border-bottom: 1px solid #000; height: 35px; margin-bottom: 4px;"></div>
          <span style="font-size: 13px; font-weight: 700; color: #1e293b; display: block;">Approved By</span>
          <span style="font-size: 12px; color: #64748b;">School Principal</span>
        </div>
      </div>
    `;
  }

  if (typeof window !== 'undefined' && typeof window.print === 'function') {
    const cleanupAdminPrint = () => {
      try {
        document.body.classList.remove('admin-printing');
      } catch (e) {}
    };
    setTimeout(() => {
      try {
        document.body.classList.add('admin-printing');
        window.addEventListener('afterprint', cleanupAdminPrint, { once: true });
        setTimeout(cleanupAdminPrint, 3000);
        window.print();
      } catch (err) {
        cleanupAdminPrint();
        console.error('Print error:', err);
      }
    }, 100);
  }
  showToast(`Print dialog opened for ${title} (${cleanRows.length} records).`, 'success');
}

export function exportSingleRecordPDF(recordTitle, details = [], filenamePrefix = 'record-details') {
  if (!details || !details.length) {
    showToast('No record details found to export.', 'warning');
    return;
  }

  const dateStr = new Date().toISOString().slice(0, 10);
  const cleanTitle = String(recordTitle || 'Record Details').trim();
  const cleanPrefix = cleanTitle.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 30) || filenamePrefix;
  const filename = `${cleanPrefix}-${dateStr}.pdf`;

  const jspdfModule = (typeof window !== 'undefined' && window.jspdf?.jsPDF) || (typeof jsPDF !== 'undefined' ? jsPDF : null);
  if (!jspdfModule) {
    printSingleRecordReport(cleanTitle, details);
    return;
  }

  try {
    const doc = new jspdfModule({ orientation: 'portrait', unit: 'mm', format: 'a4' });
    const pageWidth = doc.internal.pageSize.getWidth();
    const pageHeight = doc.internal.pageSize.getHeight();

    // DepEd Official Header
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(100, 116, 139);
    doc.text('REPUBLIC OF THE PHILIPPINES — DEPARTMENT OF EDUCATION', pageWidth / 2, 12, { align: 'center' });

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(13);
    doc.setTextColor(24, 47, 76);
    doc.text('TAGOLOAN SENIOR HIGH SCHOOL', pageWidth / 2, 18, { align: 'center' });

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(71, 85, 105);
    doc.text('Work Immersion Management Portal — Official Record Dossier', pageWidth / 2, 23, { align: 'center' });

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(15, 23, 42);
    doc.text(cleanTitle.toUpperCase(), pageWidth / 2, 30, { align: 'center' });

    const now = new Date();
    const dateFormatted = now.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
    const timeFormatted = now.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(100, 116, 139);
    doc.text(`Official Individual Record & Contents Details  |  Generated on ${dateFormatted} at ${timeFormatted}  |  DepEd Verified`, pageWidth / 2, 35, { align: 'center' });

    doc.setDrawColor(24, 47, 76);
    doc.setLineWidth(0.5);
    doc.line(14, 38, pageWidth - 14, 38);

    const bodyData = details.map(d => [String(d.label || ''), String(d.value || '')]);

    if (typeof doc.autoTable === 'function') {
      doc.autoTable({
        head: [['Field / Specification', 'Details & Official Contents']],
        body: bodyData,
        startY: 42,
        margin: { left: 14, right: 14, bottom: 35 },
        theme: 'grid',
        headStyles: {
          fillColor: [24, 47, 76],
          textColor: [255, 255, 255],
          fontStyle: 'bold',
          fontSize: 9.5
        },
        columnStyles: {
          0: { cellWidth: 55, fontStyle: 'bold', textColor: [51, 65, 85], fillColor: [248, 250, 252] },
          1: { fontStyle: 'normal', textColor: [15, 23, 42] }
        },
        styles: {
          fontSize: 9,
          cellPadding: 3.5,
          overflow: 'linebreak'
        }
      });

      const finalY = doc.lastAutoTable.finalY || 160;
      const sigY = Math.min(finalY + 20, pageHeight - 25);
      doc.setDrawColor(148, 163, 184);
      doc.setLineWidth(0.3);

      doc.line(18, sigY, 68, sigY);
      doc.setFontSize(8);
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(30, 41, 59);
      doc.text('Prepared By: System Admin', 43, sigY + 4, { align: 'center' });

      doc.line(pageWidth / 2 - 25, sigY, pageWidth / 2 + 25, sigY);
      doc.text('Verified: Immersion Coordinator', pageWidth / 2, sigY + 4, { align: 'center' });

      doc.line(pageWidth - 68, sigY, pageWidth - 18, sigY);
      doc.text('Approved: School Principal', pageWidth - 43, sigY + 4, { align: 'center' });
    }

    doc.save(filename);
    showToast(`Exported record details to PDF: ${cleanTitle}`, 'success');
  } catch (err) {
    console.error('Single record PDF error:', err);
    printSingleRecordReport(cleanTitle, details);
  }
}

export function exportSingleRecordExcel(recordTitle, details = [], filenamePrefix = 'record-details') {
  if (!details || !details.length) {
    showToast('No record details found to export.', 'warning');
    return;
  }

  const dateStr = new Date().toISOString().slice(0, 10);
  const cleanTitle = String(recordTitle || 'Record Details').trim();
  const cleanPrefix = cleanTitle.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 30) || filenamePrefix;
  const filename = `${cleanPrefix}-${dateStr}.xls`;

  const escapeXml = (val) => {
    return String(val ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&apos;');
  };

  let xml = '<?xml version="1.0"?>\n';
  xml += '<?mso-application progid="Excel.Sheet"?>\n';
  xml += '<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet"\n';
  xml += ' xmlns:o="urn:schemas-microsoft-com:office:office"\n';
  xml += ' xmlns:x="urn:schemas-microsoft-com:office:excel"\n';
  xml += ' xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet"\n';
  xml += ' xmlns:html="http://www.w3.org/TR/REC-html40">\n';
  xml += ' <Styles>\n';
  xml += '  <Style ss:ID="Default" ss:Name="Normal">\n';
  xml += '   <Alignment ss:Vertical="Center"/>\n';
  xml += '   <Borders/>\n';
  xml += '   <Font ss:FontName="Calibri" ss:Size="10" ss:Color="#000000"/>\n';
  xml += '  </Style>\n';
  xml += '  <Style ss:ID="DocTitle">\n';
  xml += '   <Alignment ss:Horizontal="Left" ss:Vertical="Center"/>\n';
  xml += '   <Font ss:FontName="Calibri" ss:Size="13" ss:Bold="1" ss:Color="#182F4C"/>\n';
  xml += '  </Style>\n';
  xml += '  <Style ss:ID="HeaderStyle">\n';
  xml += '   <Alignment ss:Horizontal="Left" ss:Vertical="Center"/>\n';
  xml += '   <Font ss:FontName="Calibri" ss:Size="10" ss:Bold="1" ss:Color="#FFFFFF"/>\n';
  xml += '   <Interior ss:Color="#1E293B" ss:Pattern="Solid"/>\n';
  xml += '  </Style>\n';
  xml += '  <Style ss:ID="FieldLabel">\n';
  xml += '   <Alignment ss:Horizontal="Left" ss:Vertical="Center"/>\n';
  xml += '   <Font ss:FontName="Calibri" ss:Size="9.5" ss:Bold="1" ss:Color="#334155"/>\n';
  xml += '   <Interior ss:Color="#F8FAFC" ss:Pattern="Solid"/>\n';
  xml += '   <Borders>\n';
  xml += '    <Border ss:Position="Bottom" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#CBD5E1"/>\n';
  xml += '    <Border ss:Position="Left" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#CBD5E1"/>\n';
  xml += '    <Border ss:Position="Right" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#CBD5E1"/>\n';
  xml += '    <Border ss:Position="Top" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#CBD5E1"/>\n';
  xml += '   </Borders>\n';
  xml += '  </Style>\n';
  xml += '  <Style ss:ID="FieldValue">\n';
  xml += '   <Alignment ss:Horizontal="Left" ss:Vertical="Center" ss:WrapText="1"/>\n';
  xml += '   <Font ss:FontName="Calibri" ss:Size="9.5" ss:Color="#0F172A"/>\n';
  xml += '   <Borders>\n';
  xml += '    <Border ss:Position="Bottom" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#CBD5E1"/>\n';
  xml += '    <Border ss:Position="Left" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#CBD5E1"/>\n';
  xml += '    <Border ss:Position="Right" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#CBD5E1"/>\n';
  xml += '    <Border ss:Position="Top" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#CBD5E1"/>\n';
  xml += '   </Borders>\n';
  xml += '  </Style>\n';
  xml += ' </Styles>\n';
  xml += ` <Worksheet ss:Name="${escapeXml(cleanTitle.slice(0, 31))}">\n`;
  xml += '  <Table>\n';
  xml += '   <Column ss:Width="160"/>\n';
  xml += '   <Column ss:Width="380"/>\n';
  xml += '   <Row ss:Height="22">\n';
  xml += `    <Cell ss:StyleID="DocTitle" ss:MergeAcross="1"><Data ss:Type="String">OFFICIAL RECORD DETAILS: ${escapeXml(cleanTitle)}</Data></Cell>\n`;
  xml += '   </Row>\n';
  xml += '   <Row ss:Height="16">\n';
  xml += `    <Cell ss:MergeAcross="1"><Data ss:Type="String">Tagoloan Senior High School - Work Immersion Management Portal | Generated on ${escapeXml(new Date().toLocaleString())}</Data></Cell>\n`;
  xml += '   </Row>\n';
  xml += '   <Row ss:Height="8"><Cell/></Row>\n';
  xml += '   <Row ss:Height="20">\n';
  xml += '    <Cell ss:StyleID="HeaderStyle"><Data ss:Type="String">Field / Property</Data></Cell>\n';
  xml += '    <Cell ss:StyleID="HeaderStyle"><Data ss:Type="String">Details &amp; Official Contents</Data></Cell>\n';
  xml += '   </Row>\n';

  details.forEach(d => {
    xml += '   <Row ss:Height="18">\n';
    xml += `    <Cell ss:StyleID="FieldLabel"><Data ss:Type="String">${escapeXml(d.label)}</Data></Cell>\n`;
    xml += `    <Cell ss:StyleID="FieldValue"><Data ss:Type="String">${escapeXml(d.value)}</Data></Cell>\n`;
    xml += '   </Row>\n';
  });

  xml += '  </Table>\n';
  xml += ' </Worksheet>\n';
  xml += '</Workbook>\n';

  const blob = new Blob([xml], { type: 'application/vnd.ms-excel;charset=utf-8' });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  setTimeout(() => {
    document.body.removeChild(link);
    URL.revokeObjectURL(link.href);
  }, 1000);

  showToast(`Exported record details to Excel: ${cleanTitle}`, 'success');
}

export function printSingleRecordReport(recordTitle, details = []) {
  if (!details || !details.length) {
    showToast('No record details found to print.', 'warning');
    return;
  }

  const cleanTitle = String(recordTitle || 'Record Details').trim();
  const now = new Date();
  const dateFormatted = now.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
  const timeFormatted = now.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });

  let printDiv = document.getElementById('adminPrintArea');
  if (!printDiv) {
    printDiv = document.createElement('div');
    printDiv.id = 'adminPrintArea';
    document.body.appendChild(printDiv);
  }

  const rowsHtml = details.map((d, idx) => `
    <tr style="background: ${idx % 2 === 0 ? '#ffffff' : '#f8fafc'};">
      <td style="padding: 9px 14px; border: 1px solid #cbd5e1; font-size: 13.5px; font-weight: 700; color: #334155; width: 35%;">${escapeHtml(d.label)}</td>
      <td style="padding: 9px 14px; border: 1px solid #cbd5e1; font-size: 13.5px; color: #0f172a; line-height: 1.45;">${escapeHtml(d.value)}</td>
    </tr>
  `).join('');

  printDiv.innerHTML = `
    <div class="print-official-header" style="text-align: center; margin-bottom: 18px; border-bottom: 2px solid #182f4c; padding-bottom: 14px;">
      <div style="font-size: 13px; font-weight: 700; text-transform: uppercase; color: #64748b; letter-spacing: 0.05em;">Republic of the Philippines &bull; Department of Education</div>
      <div style="font-size: 16px; font-weight: 800; color: #182f4c; margin: 3px 0;">TAGOLOAN SENIOR HIGH SCHOOL</div>
      <div style="font-size: 13.5px; color: #475569; font-weight: 600;">Work Immersion Management Portal — Official Record Dossier</div>
      <div style="font-size: 15.5px; font-weight: 800; color: #0f172a; margin-top: 10px; text-transform: uppercase;">${escapeHtml(cleanTitle)}</div>
      <div style="display: flex; justify-content: space-between; font-size: 12.5px; color: #64748b; margin-top: 8px;">
        <span><strong>Generated:</strong> ${dateFormatted} at ${timeFormatted}</span>
        <span><strong>Record Scope:</strong> Individual Official Contents</span>
        <span><strong>DepEd Compliance:</strong> Verified Record</span>
      </div>
    </div>
    
    <table style="width: 100%; border-collapse: collapse; margin-top: 10px; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;">
      <thead>
        <tr style="background: #182f4c; color: #ffffff;">
          <th style="padding: 9px 14px; border: 1px solid #182f4c; font-size: 13.5px; text-transform: uppercase; text-align: left; width: 35%;">Field / Property</th>
          <th style="padding: 9px 14px; border: 1px solid #182f4c; font-size: 13.5px; text-transform: uppercase; text-align: left;">Details &amp; Official Contents</th>
        </tr>
      </thead>
      <tbody>
        ${rowsHtml}
      </tbody>
    </table>
    
    <div style="display: flex; justify-content: space-between; margin-top: 45px; page-break-inside: avoid; font-family: sans-serif;">
      <div style="text-align: center; width: 180px;">
        <div style="border-bottom: 1px solid #000; height: 35px; margin-bottom: 4px;"></div>
        <span style="font-size: 13px; font-weight: 700; color: #1e293b; display: block;">Prepared By</span>
        <span style="font-size: 12px; color: #64748b;">System Administrator</span>
      </div>
      <div style="text-align: center; width: 180px;">
        <div style="border-bottom: 1px solid #000; height: 35px; margin-bottom: 4px;"></div>
        <span style="font-size: 13px; font-weight: 700; color: #1e293b; display: block;">Verified By</span>
        <span style="font-size: 12px; color: #64748b;">Immersion Coordinator</span>
      </div>
      <div style="text-align: center; width: 180px;">
        <div style="border-bottom: 1px solid #000; height: 35px; margin-bottom: 4px;"></div>
        <span style="font-size: 13px; font-weight: 700; color: #1e293b; display: block;">Approved By</span>
        <span style="font-size: 12px; color: #64748b;">School Principal</span>
      </div>
    </div>
  `;

  if (typeof window !== 'undefined' && typeof window.print === 'function') {
    const cleanupAdminPrint = () => {
      try {
        document.body.classList.remove('admin-printing');
      } catch (e) {}
    };
    setTimeout(() => {
      try {
        document.body.classList.add('admin-printing');
        window.addEventListener('afterprint', cleanupAdminPrint, { once: true });
        setTimeout(cleanupAdminPrint, 3000);
        window.print();
      } catch (err) {
        cleanupAdminPrint();
        console.error('Print error:', err);
      }
    }, 100);
  }
  showToast(`Print dialog opened for ${cleanTitle} details.`, 'success');
}

if (typeof window !== 'undefined') {
  window.exportTableToExcel = exportTableToExcel;
  window.exportTableToPDF = exportTableToPDF;
  window.printTableReport = printTableReport;
  window.exportSingleRecordPDF = exportSingleRecordPDF;
  window.exportSingleRecordExcel = exportSingleRecordExcel;
  window.printSingleRecordReport = printSingleRecordReport;
}
