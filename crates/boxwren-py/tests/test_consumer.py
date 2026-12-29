import unittest
import threading
import boxwren_py


class Consumer(unittest.TestCase):
    def test_ownership_and_threads(self):
        engine = boxwren_py.Engine()
        kill = engine.kill_handle()
        results = []
        loop = b'(module (func (export "run") (loop br 0)))'
        thread = threading.Thread(target=lambda: results.append(
            engine.execute(loop, entry="run", kill=kill, wall_ms=5000, fuel=10**12)))
        thread.start()
        add = b'(module (func (export "run") (result i32) i32.const 4))'
        report = engine.execute(add, entry="run")
        kill.kill()
        thread.join(6)
        self.assertFalse(thread.is_alive())
        self.assertEqual(results[0]["status"]["kind"], "killed")
        self.assertEqual(report["return_value"], 4)
        self.assertEqual(report["schema_version"], 1)
        with self.assertRaises((ValueError, RuntimeError)):
            engine.execute(add, entry="run", dirs=["/absent-boxwren-dir:/work"])
