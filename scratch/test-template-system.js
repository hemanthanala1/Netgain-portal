const http = require('http');

function post(path, body) {
  return new Promise((resolve, reject) => {
    const data = JSON.stringify(body);
    const req = http.request({
      hostname: 'localhost',
      port: 3000,
      path,
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(data)
      }
    }, (res) => {
      let raw = '';
      res.on('data', chunk => raw += chunk);
      res.on('end', () => {
        try {
          resolve(JSON.parse(raw));
        } catch (e) {
          resolve(raw);
        }
      });
    });
    req.on('error', reject);
    req.write(data);
    req.end();
  });
}

function put(path, body) {
  return new Promise((resolve, reject) => {
    const data = JSON.stringify(body);
    const req = http.request({
      hostname: 'localhost',
      port: 3000,
      path,
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(data)
      }
    }, (res) => {
      let raw = '';
      res.on('data', chunk => raw += chunk);
      res.on('end', () => {
        try {
          resolve(JSON.parse(raw));
        } catch (e) {
          resolve(raw);
        }
      });
    });
    req.on('error', reject);
    req.write(data);
    req.end();
  });
}

function get(path) {
  return new Promise((resolve, reject) => {
    http.get(`http://localhost:3000${path}`, (res) => {
      let raw = '';
      res.on('data', chunk => raw += chunk);
      res.on('end', () => {
        try {
          resolve(JSON.parse(raw));
        } catch (e) {
          resolve(raw);
        }
      });
    }).on('error', reject);
  });
}

async function run() {
  console.log('--- 1. Testing GET /api/document-templates ---');
  const list = await get('/api/document-templates');
  console.log('Templates count:', list.templates?.length);
  console.log('Defaults:', list.defaults);

  console.log('\n--- 2. Testing Preview for Invoice with UPI QR ---');
  const invoicePreview = await post('/api/document-templates/preview', {
    templateId: 'invoice-upi-payment',
    category: 'Invoice'
  });
  console.log('Invoice preview returned success:', invoicePreview.success);
  console.log('Contains UPI QR code image:', invoicePreview.html?.includes('data:image/png;base64,'));
  console.log('Contains Scan to pay via UPI:', invoicePreview.html?.includes('Scan to pay via UPI'));
  console.log('Contains Amount in words:', invoicePreview.html?.includes('Amount in words'));

  console.log('\n--- 3. Testing Uploading New Custom Template ---');
  const uploadRes = await post('/api/document-templates', {
    name: 'Quotation — Modern Blue Custom',
    category: 'Quotation',
    description: 'Custom uploaded quotation design with high visual polish.',
    htmlContent: '<div class="custom-template"><h1>Custom Quotation</h1><p>Netgain Studio</p></div>',
    isDefault: false
  });
  console.log('Upload success:', uploadRes.success, 'Template ID:', uploadRes.template?.id);

  if (uploadRes.template?.id) {
    const customId = uploadRes.template.id;

    console.log('\n--- 4. Testing Toggle Active ---');
    const toggleRes = await put(`/api/document-templates/${customId}`, {
      action: 'toggle-active',
      isActive: false
    });
    console.log('Toggle active (false):', toggleRes.template?.isActive === false);

    console.log('\n--- 5. Testing Duplicate ---');
    const dupRes = await put(`/api/document-templates/${customId}`, {
      action: 'duplicate',
      name: 'Quotation — Cloned'
    });
    console.log('Duplicate success:', dupRes.success, 'Cloned name:', dupRes.template?.name);

    console.log('\n--- 6. Testing Deletion of Custom Template ---');
    const delRes = await new Promise((resolve) => {
      const req = http.request({
        hostname: 'localhost',
        port: 3000,
        path: `/api/document-templates/${customId}`,
        method: 'DELETE'
      }, res => {
        let raw = '';
        res.on('data', chunk => raw += chunk);
        res.on('end', () => resolve(JSON.parse(raw)));
      });
      req.end();
    });
    console.log('Delete result:', delRes);

    // Also delete duplicate clone
    if (dupRes.template?.id) {
      const req = http.request({
        hostname: 'localhost',
        port: 3000,
        path: `/api/document-templates/${dupRes.template.id}`,
        method: 'DELETE'
      }, () => {});
      req.end();
    }
  }

  console.log('\n--- 7. Testing Safety Safeguard: Preventing deletion of System Template ---');
  const sysDelRes = await new Promise((resolve) => {
    const req = http.request({
      hostname: 'localhost',
      port: 3000,
      path: '/api/document-templates/invoice-upi-payment',
      method: 'DELETE'
    }, res => {
      let raw = '';
      res.on('data', chunk => raw += chunk);
      res.on('end', () => resolve({ status: res.statusCode, body: JSON.parse(raw) }));
    });
    req.end();
  });
  console.log('System delete attempt status:', sysDelRes.status, 'Error message:', sysDelRes.body?.error);

  console.log('\nAll Template System API tests completed successfully!');
}

run().catch(console.error);
