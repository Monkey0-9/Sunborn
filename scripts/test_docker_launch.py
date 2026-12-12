import json
import subprocess
import unittest
from unittest.mock import patch

import docker_launch


class DockerHealthTests(unittest.TestCase):
    def check_health(self, health, state="running"):
        result = subprocess.CompletedProcess([], 0, json.dumps({
            "Name": "gateway", "Health": health, "State": state,
        }))
        with patch.object(docker_launch.subprocess, "run", return_value=result), \
             patch.object(docker_launch.time, "time", side_effect=[0, 0, 2]), \
             patch.object(docker_launch.time, "sleep"):
            return docker_launch.poll_container_health(1, ["gateway"])

    def test_unhealthy_is_not_healthy(self):
        self.assertFalse(self.check_health("unhealthy"))

    def test_running_healthy_is_accepted(self):
        self.assertTrue(self.check_health("healthy"))

    def test_stopped_container_is_rejected(self):
        self.assertFalse(self.check_health("healthy", "exited"))

    def test_failed_health_never_reports_success(self):
        with patch("sys.argv", ["docker_launch.py", "--up"]), \
             patch.object(docker_launch, "check_docker_engine", return_value=True), \
             patch.object(docker_launch, "check_ports_available"), \
             patch.object(docker_launch, "ensure_secure_env"), \
             patch.object(docker_launch, "run_compose_up", return_value=True), \
             patch.object(docker_launch, "poll_container_health", return_value=False), \
             patch.object(docker_launch, "print_access_dashboard") as dashboard:
            self.assertEqual(docker_launch.main(), 1)
            dashboard.assert_not_called()


if __name__ == "__main__":
    unittest.main()
