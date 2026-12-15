package com.example.weaponmod;

import net.minecraftforge.common.config.Config;
import net.minecraftforge.common.config.ConfigManager;
import net.minecraftforge.fml.client.event.ConfigChangedEvent;
import net.minecraftforge.fml.common.Mod;
import net.minecraftforge.fml.common.eventhandler.SubscribeEvent;

@Config(modid = WeaponMod.MODID)
public class ConfigHandler
{
    @Config.Comment("Global damage multiplier for all guns")
    @Config.RangeDouble(min = 0.1, max = 10.0)
    public static double damageMultiplier = 1.0D;

    @Config.Comment("Global cooldown multiplier for all guns")
    @Config.RangeDouble(min = 0.1, max = 10.0)
    public static double cooldownMultiplier = 1.0D;

    @Mod.EventBusSubscriber(modid = WeaponMod.MODID)
    public static class Handler
    {
        @SubscribeEvent
        public static void onConfigChanged(ConfigChangedEvent.OnConfigChangedEvent event)
        {
            if (event.getModID().equals(WeaponMod.MODID))
            {
                ConfigManager.sync(WeaponMod.MODID, Config.Type.INSTANCE);
            }
        }
    }
}
