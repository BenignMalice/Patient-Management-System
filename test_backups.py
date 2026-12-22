from contextlib import closing
from pathlib import Path
import tempfile
import sqlite3
import unittest
from unittest.mock import patch

import backups


class BackupTests(unittest.TestCase):
    def setUp(self):
        tmp=tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root=Path(tmp.name).resolve()
        self.cloud=self.root/'OneDrive - Test'
        self.cloud.mkdir()
        self.source=self.root/'register.sqlite'
        self.payload=b'opaque synthetic payload'
        with closing(sqlite3.connect(self.source)) as db,db:
            db.execute('create table register(id integer primary key,content blob)')
            db.execute('insert into register values(1,?)',(self.payload,))
        mock=patch('backups.accounts',return_value=[str(self.cloud)])
        self.accounts=mock.start()
        self.addCleanup(mock.stop)

    def test_schedule_and_restore(self):
        first=backups.backup(self.source,now=7200)
        self.assertFalse(first['error'])
        self.assertEqual(backups.backup(self.source,now=10799)['last'],7200)
        with closing(sqlite3.connect(self.source)) as db,db:
            db.execute("update register set content=x'1234'")
        second=backups.backup(self.source,now=10800)
        self.assertEqual(second['last'],10800)
        self.assertNotEqual(second['filename'], first['filename'])
        manual=backups.backup(self.source,'manual',now=10810)
        self.assertEqual(manual['last'],10810)
        folder=Path(first['folder'])
        self.assertEqual(len(list(folder.iterdir())),3)
        for copy,value in [(first,self.payload),(second,b'\x12\x34')]:
            with closing(sqlite3.connect(folder/copy['filename'])) as db:
                self.assertEqual(db.execute('select content from register').fetchone()[0],value)
                self.assertEqual(db.execute('pragma integrity_check').fetchone()[0],'ok')

    def test_multiple_and_disconnected(self):
        self.accounts.return_value=[]
        self.assertTrue(backups.backup(self.source)['error'])
        other=self.root/'Other'
        other.mkdir()
        self.accounts.return_value=[str(other),str(self.cloud)]
        self.assertTrue(backups.backup(self.source)['error'])
        self.assertTrue(backups.backup(self.source,'select',str(self.root))['error'])
        self.assertFalse(backups.backup(self.source,'select',str(self.cloud))['error'])
        self.accounts.return_value=[str(other)]
        self.assertTrue(backups.backup(self.source)['error'])
        self.assertFalse(list(other.iterdir()))

    def test_empty_practice_and_failure(self):
        backups.backup(self.root/'practice.sqlite')
        self.assertFalse(list(self.cloud.iterdir()))
        with patch('backups.snapshot',side_effect=OSError):
            self.assertTrue(backups.backup(self.source)['error'])
        self.assertFalse(backups.backup(self.source)['error'])
        self.source.unlink()
        self.assertTrue(backups.backup(self.source,'manual')['error'])
        self.assertFalse(self.source.exists())
