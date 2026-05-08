import crypto from 'crypto';
import { NextResponse } from 'next/server';

function getCloudinaryEnv() {
  const cloudName = process.env.CLOUDINARY_CLOUD_NAME;
  const apiKey = process.env.CLOUDINARY_API_KEY;
  const apiSecret = process.env.CLOUDINARY_API_SECRET;

  if (!cloudName || !apiKey || !apiSecret) {
    throw new Error('Cloudinary environment variables are missing');
  }

  return { cloudName, apiKey, apiSecret };
}

export async function POST(request) {
  try {
    const { publicId } = await request.json();
    if (!publicId || typeof publicId !== 'string') {
      return NextResponse.json({ ok: false, message: 'publicId is required' }, { status: 400 });
    }

    const { cloudName, apiKey, apiSecret } = getCloudinaryEnv();
    const timestamp = Math.floor(Date.now() / 1000);
    const signatureBase = `public_id=${publicId}&timestamp=${timestamp}${apiSecret}`;
    const signature = crypto.createHash('sha1').update(signatureBase).digest('hex');

    const body = new URLSearchParams({
      public_id: publicId,
      timestamp: String(timestamp),
      api_key: apiKey,
      signature
    });

    const response = await fetch(`https://api.cloudinary.com/v1_1/${cloudName}/image/destroy`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded'
      },
      body
    });

    const result = await response.json();
    if (!response.ok) {
      return NextResponse.json(
        { ok: false, message: result?.error?.message || 'Cloudinary delete failed', result },
        { status: response.status }
      );
    }

    return NextResponse.json({ ok: true, result });
  } catch (error) {
    return NextResponse.json(
      { ok: false, message: error?.message || 'Unexpected server error' },
      { status: 500 }
    );
  }
}
