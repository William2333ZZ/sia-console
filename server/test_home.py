"""What a home says about itself, and what the command line and the settings file make of it."""
import os

from server.commands import shell_word
from server.for_tests import InFolder, put
from server.home import is_home, read_home, setup_needed
from server.options import folder_of, kept_for, start_options
from server.settings import NotStarted

join = os.path.join


def checkout(folder):
    put(join(folder, "kernel/supervisor.py"), "")
    return put(join(folder, "bin/sia"), "#!/bin/sh\n")


class Home(InFolder):
    def test_of_a_home_from_sia_start_the_orders_stay_in_the_home_for_each_project_and_for_sia_itself_and_no_repository_comes_up(self):
        h = read_home(self.home_with({"github": {"kind": "local"}, "projects": {"my-app": {"repo": "local/my-app"}, "blog": {"repo": "local/blog"}}}))
        self.assertEqual((h["error"], h["local"], h["goalRepo"]), (None, True, None))
        self.assertEqual(h["places"], [
            {"id": "blog", "name": "blog", "where": None, "labels": []},
            {"id": "my-app", "name": "my-app", "where": None, "labels": []},
            {"id": "sia", "name": "SIA itself", "where": None, "labels": []},
        ])

    def test_with_its_orders_on_github_each_goes_to_the_repository_sia_reads_it_from_with_the_label_that_names_the_project(self):
        h = read_home(self.home_with({"github": {"kind": "gh", "repo": "me/orders"}, "picking": {"goal_repo": "me/goal"}, "projects": {"own": {"repo": "me/own", "queue": "own"}, "shared": {"repo": "me/shared"}}}))
        self.assertEqual((h["local"], h["goalRepo"]), (False, "me/goal"))
        self.assertEqual(h["places"], [
            {"id": "own", "name": "own", "where": "me/own", "labels": []},
            {"id": "shared", "name": "shared", "where": "me/orders", "labels": ["project:shared"]},
            {"id": "sia", "name": "SIA itself", "where": "me/orders", "labels": []},
        ])

    def test_sias_queues_are_one_shared_and_one_for_each_project_with_its_own_each_with_its_issues_approvals_and_the_accounts_that_count(self):
        projects = {"own": {"repo": "Me/Own", "queue": "own"}, "shared": {"repo": "me/shared"}}

        def queues(github):
            folder = self.home_with({"github": github, "projects": projects})
            return [{**q, "file": q["file"] and q["file"].replace(f"{folder}/kernel/state/", ""), "records": q["records"].replace(f"{folder}/kernel/", "")} for q in read_home(folder)["queues"]]

        both = {"registered": ["own", "shared"]}
        # The Kernel writes the repository in lower case here, which counts on Linux
        own_records, records = "state/projects/own/queue/me/own", "state"
        self.assertEqual(queues({"kind": "gh", "repo": "Acme/Orders", "trusted_authors": ["Jane"]}), [
            {**both, "name": "own", "projects": ["own"], "repo": "Me/Own", "file": None, "records": own_records, "trusted": ["me", "jane"]},
            {**both, "name": "sia", "projects": ["shared", "sia"], "repo": "Acme/Orders", "file": None, "records": records, "trusted": ["acme", "jane"]},
        ])
        self.assertEqual(queues({"kind": "local", "trusted_authors": ["Jane"]}), [
            {**both, "name": "own", "projects": ["own"], "repo": "Me/Own", "file": None, "records": own_records, "trusted": ["me", "jane"]},
            {**both, "name": "sia", "projects": ["shared", "sia"], "repo": None, "file": "local-queue.json", "records": records, "trusted": None},
        ])
        for github in ({}, {"kind": "fake", "repo": "a/b"}):
            self.assertEqual([(q["name"], q["repo"], q["file"]) for q in queues(github)], [("own", None, None), ("sia", None, None)], "where they are is not known")

    def test_of_a_home_from_sia_start_a_project_keeps_its_orders_there_wherever_its_code_is_and_with_a_queue_of_its_own_where_that_is(self):
        folder = self.home_with({"github": {"kind": "local"}, "projects": {
            "app": {"repo": "ann/app"}, "app-own": {"repo": "ann/app-own", "queue": "own"}, "shop": {"repo": "local/shop"}, "shop-own": {"repo": "local/shop-own", "queue": "own"}}})
        h, state = read_home(folder), join(folder, "kernel/state")
        self.assertEqual([(p["id"], p["where"], p["labels"]) for p in h["places"]],
                         [("app", None, []), ("app-own", "ann/app-own", []), ("shop", None, []), ("shop-own", None, []), ("sia", None, [])])
        self.assertEqual([(q["name"], q["projects"], q["repo"], q["file"]) for q in h["queues"]], [
            ("app-own", ["app-own"], "ann/app-own", None), ("shop-own", ["shop-own"], None, f"{state}/projects/shop-own/local-queue.json"),
            ("sia", ["app", "shop", "sia"], None, f"{state}/local-queue.json")])

    def test_a_project_that_is_a_folder_keeps_its_orders_in_the_home_also_where_sias_own_are_on_github(self):
        folder = self.home_with({"github": {"kind": "gh", "repo": "ann/orders", "trusted_authors": ["Jane"]}, "projects": {"shop": {"repo": "local/shop", "folder": "/home/ann/shop"}, "site": {"repo": "ann/site"}}})
        h, state = read_home(folder), join(folder, "kernel/state")
        self.assertEqual([(p["id"], p["where"], p["labels"]) for p in h["places"]], [("shop", None, []), ("site", "ann/orders", ["project:site"]), ("sia", "ann/orders", [])], "nothing about it goes to GitHub")
        odd = read_home(self.home_with({"github": {"kind": "gh", "repo": "ann/orders"}, "projects": {"shop": {"repo": "Local/Shop"}}}))
        self.assertEqual([(q["name"], q["repo"]) for q in odd["queues"]], [("shop", None), ("sia", "ann/orders")])
        both = {"registered": ["shop", "site"]}
        self.assertEqual(h["queues"], [
            {**both, "name": "shop", "projects": ["shop"], "repo": None, "file": f"{state}/projects/shop/local-queue.json", "records": f"{state}/projects/shop/queue/local/shop", "trusted": None},
            {**both, "name": "sia", "projects": ["site", "sia"], "repo": "ann/orders", "file": None, "records": state, "trusted": ["ann", "jane"]},
        ])

    def test_a_home_whose_settings_name_no_usable_place_offers_none_instead_of_somebody_elses_repository(self):
        for config in [{}, {"github": {"kind": "gh"}}, {"github": {"kind": "gh", "repo": "--repo=x/y"}}, {"github": {"kind": "gh", "repo": "a/b\n"}}, {"github": {"kind": "fake", "repo": "a/b"}}, {"github": "local"}, {"github": {"kind": "gh", "repo": "a b/c"}, "picking": {"goal_repo": 5}}]:
            h = read_home(self.home_with(config))
            self.assertEqual((h["places"], h["goalRepo"]), ([], None), config)
        odd = read_home(self.home_with({"github": {"kind": "local"}, "projects": {"--home": {}, "A b": {}, "a\n": {}, "ok": {}}}))
        self.assertEqual([p["id"] for p in odd["places"]], ["ok", "sia"], "a project name that cannot be one is not offered")
        self.assertEqual((list(odd["about"]), read_home("/nowhere")["about"]), (["ok"], {}))

    def test_whether_sia_saves_versions_of_a_persons_folder_is_yes_no_or_not_known(self):
        projects = {name: {"repo": repo, **more} for name, repo, more in [
            ("on", "local/on", {"saves": True}), ("off", "local/off", {"saves": False}), ("older", "local/older", {}), ("odd", "local/odd", {"saves": "no"}), ("site", "ann/site", {"saves": True}), ("bare", None, {"saves": True})]}
        about = read_home(self.home_with({"github": {"kind": "local"}, "projects": projects}))["about"]
        self.assertEqual({name: p["saves"] for name, p in about.items()}, {"on": True, "off": False, "older": False, "odd": None, "site": None, "bare": None})

    def test_a_folder_that_is_no_home_or_one_whose_settings_cannot_be_read_says_so(self):
        folder = self.temp()
        self.assertFalse(is_home(folder))
        self.assertRegex(read_home(folder)["error"], r"no kernel/config\.json")
        for bad in ("{oops", '{"a": NaN}', "[" * 100_000):
            self.assertRegex(read_home(self.home_with(bad))["error"], r"kernel/config\.json is not valid JSON")
        self.assertRegex(read_home(self.home_with([]))["error"], r"kernel/config\.json is not an object")
        self.assertEqual(read_home(folder)["places"], [])

    def test_sias_own_program_is_what_the_home_recorded_then_the_copy_in_its_kernel_store_then_the_clone_the_start_names_else_none(self):
        root = self.temp()
        beside, folder = join(root, "sia"), self.home_with({})
        self.assertIsNone(read_home(folder, beside)["sia"])
        put(join(beside, "bin/sia"), "")
        self.assertIsNone(read_home(folder, beside)["sia"], "a folder called sia that is not SIA")
        clone = checkout(beside)
        self.assertEqual(read_home(folder, beside)["sia"], clone)
        self.assertIsNone(read_home(folder)["sia"], "nothing looks beside the console by itself: a test would find, and run, a real sia there")
        stored = put(join(folder, "kernel/kernels/v2/bin/sia"), "")
        put(join(folder, "kernel/kernels/current.json"), {"current": "v2", "repo": join(root, "gone")})
        self.assertEqual(read_home(folder, beside)["sia"], stored)
        recorded = checkout(join(root, "elsewhere"))
        put(join(folder, "kernel/kernels/current.json"), {"current": "v2", "repo": join(root, "elsewhere")})
        self.assertEqual(read_home(folder, beside)["sia"], recorded)

    def test_without_sias_program_it_says_what_to_type_as_a_person_has_to_type_it(self):
        self.assertIsNone(setup_needed({"dir": "/h", "error": None}, "/x/sia"))
        self.assertEqual(setup_needed({"dir": "/My Home", "error": None}, None)["command"], "python3 server/main.py --home '/My Home' --sia ~/sia")
        self.assertEqual([shell_word(w) for w in ("/a/b-c", "/My Home/x", "it's", "a\n")], ["/a/b-c", "'/My Home/x'", "'it'\\''s'", "'a\n'"])


class Options(InFolder):
    def start(self, argv, user=None, cwd=None, env=None):
        user = user or self.user
        return start_options(argv, env=env or {}, cwd=cwd or user, user_home=user)

    def setUp(self):
        self.user = self.temp()
        self.base = join(self.user, ".sia-console")
        self.file = join(self.base, "config.json")
        self.home = self.home_with({}, join(self.user, "sia-home"))

    def refused(self, why, argv, **how):
        with self.assertRaisesRegex(NotStarted, why):
            self.start(argv, **how)

    def test_home_is_all_it_takes_the_state_goes_to_a_folder_of_that_homes_own_and_the_same_home_finds_it_again(self):
        a = self.start(["--home", self.home])
        self.assertEqual(a["home"], self.home)
        self.assertRegex(a["stateDir"], f"^{self.user}/\\.sia-console/homes/sia-home-[0-9a-f]{{8}}$")
        os.symlink(self.home, join(self.user, "link"))
        for argv, how in [
            ([f"--home={self.home}/"], {}),
            (["--home", "~/sia-home"], {}),  # a ~ the shell left alone
            (["--home", "sia-home"], {}),
            (["--home", "sia-home"], {"cwd": "/", "env": {"INIT_CWD": self.user}}),  # npm start runs in the console's folder: INIT_CWD is where it was typed
            (["--home", join(self.user, "link")], {}),
            ([], {"env": {"SIA_HOME": self.home}}),  # as it does for sia
        ]:
            self.assertEqual(self.start(argv, **how), a, argv)
        self.assertNotEqual(self.start(["--home", self.home_with({})])["stateDir"], a["stateDir"])

    def test_a_home_keeps_the_folder_and_the_address_that_it_had_while_the_server_was_another_program(self):
        """Its data is in that folder, and the tabs that are open ask at that address."""
        home = "/home/me/sia-home é"
        self.assertEqual((folder_of(home, "/s"), kept_for(home, "48630-48639")[0]), ("/s/homes/sia-home é-ff58cbf9", 48635))

    def test_the_settings_file_names_the_home_when_nothing_else_does_and_that_homes_data_is_kept_beside_the_file(self):
        put(self.file, {"siaHome": self.home, "goalRepo": "me/goal", "siaBin": "/x/sia"})
        a = self.start([])
        self.assertEqual([a[k] for k in ("home", "stateDir", "liveJson", "goalRepo", "sia", "unused")], [self.home, self.base, join(self.base, "live.json"), "me/goal", "/x/sia", None])
        self.assertEqual(self.start(["--home", self.home]), a)
        other = self.home_with({})
        self.assertEqual(self.start([], env={"SIA_HOME": other})["home"], self.home, "SIA_HOME does not overrule it")
        self.assertTrue(self.start(["--home", other])["stateDir"].startswith(join(self.base, "homes/")))

    def test_sia_home_is_used_when_there_is_a_settings_file_that_names_no_home(self):
        put(self.file, {"proxy": "http://127.0.0.1:7890"})
        a = self.start([], env={"SIA_HOME": self.home})
        self.assertEqual((a["home"], a["proxy"]), (self.home, "http://127.0.0.1:7890"))
        self.assertRegex(a["stateDir"], "/homes/sia-home-")

    def test_the_settings_file_counts_with_home_too_all_of_it_for_its_own_home_and_for_another_what_is_not_about_a_home(self):
        other = self.home_with({}, join(self.user, "other"))
        general = {"port": 8795, "proxy": "http://127.0.0.1:7890", "exportSeconds": 9}
        its = {"goalRepo": "me/goal", "orderRepos": ["me/orders"], "liveJson": "/x/live.json", "exportArgs": ["--window", "30"]}
        put(self.file, {"siaHome": self.home, "siaBin": "/x/sia", **general, **its})
        own = self.start(["--home", self.home])
        self.assertLessEqual({**general, "sia": "/x/sia", "unused": None}.items(), own.items())
        self.assertEqual({k: own[k] for k in its}, its)
        a = self.start(["--home", other])
        self.assertLessEqual(general.items(), a.items())
        self.assertEqual([a[k] for k in ("sia", "goalRepo", "orderRepos", "exportArgs", "liveJson")], [None, None, None, [], join(a["stateDir"], "live.json")], "another home gets nothing that is about this one")
        self.assertEqual(a["unused"], f"{self.file} is about {self.home}, so its siaBin, goalRepo, orderRepos, liveJson, exportArgs are not used here.")
        self.assertEqual(self.start(["--home", other, "--port", "8796"])["port"], 8796)
        put(self.file, {"goalRepo": "me/goal", "exportSeconds": 9})
        self.assertRegex(self.start(["--home", other])["unused"], r'names no home, so its goalRepo is not used\. Add "siaHome": ".*other" to it, and it counts')

    def test_a_bad_key_in_the_settings_file_stops_the_start_with_home_as_well_and_names_the_file(self):
        for content, why in [
            ({"proxi": "x"}, "unknown settings: proxi"), ({"proxy": "x"}, "proxy must be"), ({"proxy": "http://127.0.0.1:1\n"}, "proxy must be"), ({"goalRepo": "x"}, "goalRepo must be"),
            ({"siaHome": "relative/home"}, "siaHome must be an absolute path"), ({"siaBin": "sia"}, "siaBin must be an absolute path"), ({"siaBin": ["/bin/sh", "-c"]}, "siaBin must be"),
            ({"exportSeconds": -1}, "exportSeconds must be"), ({"exportSeconds": True}, "exportSeconds must be"), ({"exportSeconds": None}, "exportSeconds must be"), ({"port": 70000}, "port must be"), ({"port": True}, "port must be"),
            ({"exportArgs": "--window 30"}, "exportArgs must be"), ({"exportArgs": ["--watch", "5"]}, "must not have --watch"), ("{oops", "not valid JSON"), ("[]", "must be an object"),
        ]:
            put(self.file, content)
            self.refused(f"{self.file}.*{why}", ["--home", self.home])
        put(self.file, {"proxy": None, "port": None})
        self.start(["--home", self.home])

    def test_a_settings_file_from_before_goes_on_working_and_what_the_page_has_no_use_for_any_more_does_not_count(self):
        put(self.file, {"siaHome": self.home, "port": 8791, "model": "opus", "readDirs": ["/x"]})
        a = self.start([])
        self.assertEqual((a["port"], a["unused"], {"model", "readDirs"} & a.keys()), (8791, None, set()))
        self.assertIsNone(self.start(["--home", self.home_with({})])["unused"])

    def test_state_names_another_folder_for_the_settings_and_the_data(self):
        state = join(self.user, "s")
        put(join(state, "config.json"), {"siaHome": self.home, "port": 8791})
        put(self.file, "{oops")
        a = self.start(["--state", state])
        self.assertEqual((a["home"], a["stateDir"], a["port"]), (self.home, state, 8791))

    def test_without_a_home_it_says_what_to_run_with_a_settings_file_as_without_one(self):
        says = r"python3 server/main\.py --home ~/sia-home[\s\S]*bin/sia start[\s\S]*bin/sia demo"
        self.refused(says, [])
        put(self.file, {"exportSeconds": 9})
        self.refused(says, [])

    def test_a_home_that_is_gone_is_refused_wherever_its_name_came_from(self):
        self.refused("/nowhere/sia-home is not a SIA home", [], env={"SIA_HOME": "/nowhere/sia-home"})
        put(self.file, {"siaHome": "/nowhere/sia-home"})
        self.refused("/nowhere/sia-home is not a SIA home", [])

    def test_a_port_a_range_of_them_or_a_time_that_is_none_is_refused(self):
        for port in ("x", "-1", "70000", "1.5", ""):
            self.refused("--port must be", ["--home", self.home, f"--port={port}"])
        for ports in ("", "5", "9-5", "0-9", "1-70000", "a-b", "5-9\n"):
            self.refused("--ports must be", ["--home", self.home, f"--ports={ports}"])
        for minutes in ("", "x", "0", "-1", "nan", "inf"):
            self.refused("--until-unused must be", ["--home", self.home, f"--until-unused={minutes}"])

    def test_the_ports_of_a_range_are_all_of_them_once_from_this_homes_own_place_on_and_the_same_at_each_start(self):
        homes = [self.home_with({}, join(self.user, f"h{k}")) for k in range(12)]
        orders = [self.start(["--home", h, "--ports", "48630-48639"])["ports"] for h in homes]
        for h, ports in zip(homes, orders):
            self.assertEqual(sorted(ports), list(range(48630, 48640)))
            self.assertEqual(ports, self.start(["--home", h, "--ports", "48630-48639"])["ports"])
            self.assertTrue(all(b == a + 1 or (a, b) == (48639, 48630) for a, b in zip(ports, ports[1:])))
        self.assertGreater(len({ports[0] for ports in orders}), 1)
        self.assertEqual(self.start(["--home", self.home])["ports"], [])

    def test_a_folder_that_is_not_a_home_is_refused_and_the_home_in_it_is_named(self):
        self.refused(r"is not a SIA home: it has no kernel/config\.json\.$", ["--home", self.temp()])
        self.refused(f"python3 server/main\\.py --home {self.home}", ["--home", self.user])

    def test_sia_names_sias_folder_or_its_program_and_anything_else_and_an_unknown_option_is_refused(self):
        program = checkout(join(self.user, "code/sia"))
        for given in ("code/sia", program):
            self.assertEqual(self.start(["--home", self.home, "--sia", given])["sia"], program)
        self.refused("has no bin/sia", ["--home", self.home, "--sia", self.user])
        self.refused("--hom", ["--hom", self.home])
        self.refused("--home", ["--home"])
        self.refused(r"python3 server/main\.py --home", [self.home])
