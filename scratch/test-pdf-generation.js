const http = require('http');

async function testPdf() {
  console.log('--- Testing /api/generate-pdf with Invoice & UPI QR ---');
  const payload = {
    docType: 'Invoice',
    templateId: 'invoice-upi-payment',
    clientName: 'Acme Technologies',
    projectTitle: 'Mobile Application & Cloud Setup',
    subtotal: 50000,
    grandTotal: 59000,
    items: [
      {
        serviceName: 'Full-Stack Development',
        finalPrice: 50000,
        quantity: 1,
        deliverables: ['Responsive design', 'Payment gateway integration']
      }
    ],
    bankSettings: {
      accountName: 'Netgain Studio',
      accountNumber: '50200098765432',
      bank: 'HDFC Bank',
      ifsc: 'HDFC0001234',
      upiId: 'netgain@hdfc'
    }
  };

  const data = JSON.stringify(payload);
  const req = http.request({
    hostname: 'localhost',
    port: 3000,
    path: '/api/generate-pdf',
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Content-Length': Buffer.byteLength(data)
    }
  }, res => {
    let chunks = [];
    res.on('data', c => chunks.push(c));
    res.on('end', () => {
      const buffer = Buffer.concat(chunks);
      console.log('Status code:', res.statusCode);
      console.log('Content-Type:', res.headers['content-type']);
      console.log('Content-Disposition:', res.headers['content-disposition']);
      console.log('PDF buffer size:', buffer.length, 'bytes');
      console.log('Is valid PDF header (%PDF):', buffer.slice(0, 5).toString());
    });
  });

  req.on('error', console.error);
  req.write(data);
  req.end();
}

testPdf();
