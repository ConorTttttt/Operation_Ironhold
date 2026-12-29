import hashlib
import json
from pathlib import Path
import sys
import tempfile
import time
import unittest
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import session_setup as s

class SessionSetupTests(unittest.TestCase):
    def session(self):
        return {'kind':'ironhold-manual-pinned-lan-v1','room':'ironhold45','mode':'coop',
                'session_id':'deadbeef12345678','content_sha256':hashlib.sha256(s.INDEX.read_bytes()).hexdigest(),
                'expires_unix':int(time.time())+3600}
    def offer(self, sess, role='client'):
        return {'kind':'ironhold-peer-offer-v1', **{k:sess[k] for k in ('room','mode','session_id','content_sha256','expires_unix')},
                'role':role,'agent':'ironhold_client' if role=='client' else 'ironhold_host',
                'endpoint_id':'f'*64, 'ip':'192.168.1.22','port':47444}
    def test_manifest_content_fingerprint_and_expiry(self):
        session=self.session()
        s.validate_common(session)
        with self.assertRaisesRegex(ValueError,'differs'):s.validate_common({**session,'content_sha256':'a'*64})
        with self.assertRaisesRegex(ValueError,'expired'):s.validate_common({**session,'expires_unix':int(time.time())-1})
    def test_offer_pins_session_endpoint_and_role(self):
        sess=self.session();offer=self.offer(sess)
        self.assertEqual(s.check_offer(offer,sess,'client'),('192.168.1.22',47444))
        for change in ({'mode':'pvp'},{'role':'host'},{'session_id':'other'},{'endpoint_id':'bad'}):
            with self.subTest(change=change):
                with self.assertRaises(ValueError):s.check_offer({**offer,**change},sess,'client')
    def test_finalization_keeps_private_inputs_separate(self):
        sess=self.session()
        with tempfile.TemporaryDirectory() as root:
            d=Path(root);s.write_private(d/'config.pending.json',
                {'role':'host','room':sess['room'],'mode':sess['mode'],'session_id':sess['session_id'],
                 'key_file':str(d/'endpoint-secret.bin'),'peer_endpoint_id':'PENDING_IDENTITY'})
            s.write_public(d/'session.json',sess)
            s.write_public(d/'client.offer.json',self.offer(sess))
            s.finish(d,d/'client.offer.json')
            config=json.loads((d/'config.json').read_text())
            self.assertEqual(config['peer_endpoint_id'],'f'*64)
            self.assertEqual(config['peer_ip'],'192.168.1.22:47444')
            self.assertEqual((d/'config.json').stat().st_mode&0o077,0)
            with self.assertRaisesRegex(FileExistsError,''):s.finish(d,d/'client.offer.json')
    def test_ip_checks(self):
        for invalid in ('0.0.0.0','ff02::1','bad','169.254.0.1'):
            with self.assertRaises(ValueError):s.ipv4(invalid)
        self.assertEqual(s.ipv4('127.0.0.1'),'127.0.0.1')

if __name__=='__main__':unittest.main()
