"""Private original PDF delivery through R2; credentials never reach the browser."""
import os
import re

import boto3
from botocore.config import Config
from botocore.session import Session
from botocore.configprovider import ConstantProvider


class R2Booklets:
    def __init__(self):
        account = os.getenv('R2_ACCOUNT_ID', '')
        self.bucket = os.getenv('R2_BOOKLET_BUCKET', '')
        self.environment = os.getenv('APP_ENV', '')
        access = os.getenv('R2_ACCESS_KEY_ID', '')
        secret = os.getenv('R2_SECRET_ACCESS_KEY', '')
        if (not re.fullmatch(r'[a-f0-9]{32}', account)
                or not re.fullmatch(r'[a-z0-9][a-z0-9-]{1,61}[a-z0-9]', self.bucket)
                or self.environment not in {'staging', 'production'} or not access or not secret):
            raise ValueError('Private R2 booklet storage is not configured')
        # R2 uses only its explicit credentials, independent of any unrelated
        # AWS profile configured on the operator's machine.
        session = Session()
        session.get_component('config_store').set_config_provider('profile', ConstantProvider(None))
        self.client = boto3.Session(botocore_session=session).client(
            's3', endpoint_url=f'https://{account}.r2.cloudflarestorage.com',
            aws_access_key_id=access, aws_secret_access_key=secret, region_name='auto',
            config=Config(signature_version='s3v4', connect_timeout=3, read_timeout=30,
                          retries={'mode': 'standard', 'total_max_attempts': 2},
                          request_checksum_calculation='when_required',
                          response_checksum_validation='when_required',
                          s3={'addressing_style': 'path'}),
        )

    def validate_key(self, slug, key):
        if (not re.fullmatch(r'[a-z0-9-]{3,80}', slug)
                or not re.fullmatch(re.escape(f'{self.environment}/booklets/{slug}/')
                                    + r'[a-f0-9]{32}\.pdf', key)):
            raise ValueError('Invalid private booklet asset')

    def upload(self, slug, key, path, digest):
        self.validate_key(slug, key)
        with path.open('rb') as source:
            self.client.put_object(
                Bucket=self.bucket, Key=key, Body=source, ContentLength=path.stat().st_size,
                ContentType='application/pdf',
                CacheControl='private, no-store', Metadata={'sha256': digest},
            )

    def check(self, slug, asset):
        self.validate_key(slug, asset['object_key'])
        if asset['environment'] != self.environment:
            raise ValueError('Booklet environment mismatch')
        info = self.client.head_object(Bucket=self.bucket, Key=asset['object_key'])
        if (info.get('ContentLength') != asset['file_bytes']
                or info.get('ContentType') != 'application/pdf'
                or info.get('Metadata', {}).get('sha256') != asset['sha256']):
            raise ValueError('Private PDF does not match the reviewed asset')

    def download_url(self, slug, asset):
        self.check(slug, asset)
        return self.client.generate_presigned_url(
            'get_object', Params={
                'Bucket': self.bucket, 'Key': asset['object_key'],
                'ResponseContentDisposition': f'attachment; filename="{slug}.pdf"',
                'ResponseContentType': 'application/pdf',
                'ResponseCacheControl': 'private, no-store',
            }, ExpiresIn=120, HttpMethod='GET',
        )
