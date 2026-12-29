import importlib.util
from pathlib import Path
import json
import tempfile
import unittest

SOURCE=Path(__file__).parent/'moq_two_process.py'
spec=importlib.util.spec_from_file_location('moq_two_process',SOURCE)
smoke=importlib.util.module_from_spec(spec)
spec.loader.exec_module(smoke)

class ConfigAndEnvelopeTests(unittest.TestCase):
    def setUp(self):
        self.temp=tempfile.TemporaryDirectory(prefix='ironhold-test-')
        self.addCleanup(self.temp.cleanup)
        self.root=Path(self.temp.name)
        self.index=self.root/'index.html'
        self.index.write_text('<p>Content fingerprint test</p>')

    def test_configs_have_distinct_secret_keys_and_roles(self):
        configs=smoke.create_configs(self.root,self.index,'coop')
        a,b=[x for x,_ in configs]
        self.assertNotEqual(a['local_agent'],b['local_agent'])
        self.assertEqual(a['peer_agent'],b['local_agent'])
        self.assertEqual(a['peer_ip'].split(':')[1],b['bind_ip'].split(':')[1])
        self.assertEqual(a['session_id'],b['session_id'])
        self.assertEqual(a['content_sha256'],b['content_sha256'])
        self.assertNotEqual(Path(a['key_file']).read_bytes(),Path(b['key_file']).read_bytes())
        self.assertEqual(len(Path(a['key_file']).read_bytes()),32)
        self.assertEqual(Path(a['key_file']).stat().st_mode&0o777,0o600)

    def test_input_envelope_and_receipt(self):
        cfg,_=smoke.create_configs(self.root,self.index,'pvp')[1]
        p=smoke.packet(cfg,'inputs',{'type':'input','input':smoke.valid_input(),'matchId':'match1'})
        self.assertEqual(p['track'],'operation-ironhold/v2/looptest/pvp/client/inputs')
        self.assertEqual(json.loads(p['payload'])['input']['seq'],1)
        receipt=smoke.packet(cfg,'receipts',receipt_for='f'*32)
        self.assertNotIn('payload',receipt)
        self.assertEqual(len(receipt),8)

    def test_events_have_hex_event_ids(self):
        cfg,_=smoke.create_configs(self.root,self.index,'coop')[1]
        e=smoke.packet(cfg,'events',{'type':'shot','seq':1,'matchId':'match1'})
        self.assertEqual(len(e['event_id']),32)
        self.assertEqual(e['role'],'client')

if __name__=='__main__':unittest.main()

class GuardTests(unittest.TestCase):
    def test_rejects_script_fixture_instead_of_claiming_real_moq(self):
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp)
            exe=root/'fake-driver'
            exe.write_text('#!/bin/sh\necho fake\n')
            exe.chmod(0o700)
            idx=root/'index.html';idx.write_text('test')
            with self.assertRaisesRegex(RuntimeError,'ELF driver'):
                smoke.test_driver(exe,idx,'coop',10)


class LatestWarmupTests(unittest.TestCase):
    def test_latest_resends_same_state_after_subscription_warmup(self):
        class Sender:
            def __init__(self): self.sent = []
            def send(self, packet): self.sent.append(packet)
        class Receiver:
            role = "host"
            def __init__(self): self.calls = 0
            def expect(self, pred, timeout, label):
                self.calls += 1
                if self.calls == 1: raise TimeoutError("subscription not ready")
                item = {"kind": "received", "packet": {"tick": 99}}
                if pred(item): return item
                raise TimeoutError("not received")
        send, recv = Sender(), Receiver()
        result = smoke.expect_latest(send, recv, {"tick":99}, 2.0, "latest test")
        self.assertEqual(result["packet"]["tick"], 99)
        self.assertEqual(len(send.sent), 2)
        self.assertEqual(send.sent[0], send.sent[1])
