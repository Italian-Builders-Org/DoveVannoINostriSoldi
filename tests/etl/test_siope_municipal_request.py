import unittest

import siope_municipal_core as core


class SiopeRequestIdentityTest(unittest.TestCase):
    def test_indicepa_requests_use_the_short_client_name(self) -> None:
        # IndicePA answers HTTP 500 to any client name containing the project
        # name (observed 2026-12-19), while the short name is served normally.
        ipa = core.request(core.IPA_ADMINISTRATIONS_URL, range_byte=True)
        self.assertEqual(ipa.get_header("User-agent"), core.IPA_USER_AGENT)
        self.assertNotIn("dovevannoinostrisoldi", core.IPA_USER_AGENT.lower())
        self.assertEqual(ipa.get_header("Range"), "bytes=0-0")

    def test_other_sources_keep_the_project_client_name(self) -> None:
        siope = core.request(f"{core.SIOPE_BASE}/{core.SIOPE_REGISTRY_FILE}")
        self.assertEqual(siope.get_header("User-agent"), core.USER_AGENT)
        self.assertIsNone(siope.get_header("Range"))


if __name__ == "__main__":
    unittest.main()
