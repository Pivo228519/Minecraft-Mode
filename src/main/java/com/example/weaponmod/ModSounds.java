package com.example.weaponmod;

import net.minecraft.util.ResourceLocation;
import net.minecraft.util.SoundEvent;
import net.minecraftforge.event.RegistryEvent;
import net.minecraftforge.fml.common.Mod;
import net.minecraftforge.fml.common.eventhandler.SubscribeEvent;

@Mod.EventBusSubscriber(modid = WeaponMod.MODID)
public class ModSounds
{
    public static final SoundEvent GUNSHOT = new SoundEvent(new ResourceLocation(WeaponMod.MODID, "gunshot")).setRegistryName(WeaponMod.MODID, "gunshot");
    public static final SoundEvent RELOAD = new SoundEvent(new ResourceLocation(WeaponMod.MODID, "reload")).setRegistryName(WeaponMod.MODID, "reload");
    public static final SoundEvent INSPECT = new SoundEvent(new ResourceLocation(WeaponMod.MODID, "inspect")).setRegistryName(WeaponMod.MODID, "inspect");
    public static final SoundEvent EMPTY_CLICK = new SoundEvent(new ResourceLocation(WeaponMod.MODID, "empty_click")).setRegistryName(WeaponMod.MODID, "empty_click");

    @SubscribeEvent
    public static void registerSounds(RegistryEvent.Register<SoundEvent> event)
    {
        event.getRegistry().register(GUNSHOT);
        event.getRegistry().register(RELOAD);
        event.getRegistry().register(INSPECT);
        event.getRegistry().register(EMPTY_CLICK);
    }
}
