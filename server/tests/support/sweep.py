STAGE = 1030101
COMBO = 109504


def sweep(self, *, combo=COMBO, times=3, mimir=True):
    common = dict(
        type=1,
        dest=STAGE,
        activity_id=1234,
        battle_times=times,
        hero_list=[dict(hero_type=1, hero_id=1284)],
        cooperate_unique_skill_id=combo,
    )
    if mimir:
        common["mimir_info"] = dict(mimir_id=1, chip_list=[1, 2])
    return self.call(54038, dict(common_info=common), 54039)
