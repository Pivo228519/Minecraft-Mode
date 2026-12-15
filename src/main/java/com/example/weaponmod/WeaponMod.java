package com.example.weaponmod;

import net.minecraftforge.fml.common.Mod;
import net.minecraftforge.fml.common.Mod.EventHandler;
import net.minecraftforge.fml.common.Mod.Instance;
import net.minecraftforge.fml.common.FMLCommonHandler;
import net.minecraftforge.fml.common.event.FMLInitializationEvent;
import net.minecraftforge.fml.common.event.FMLPreInitializationEvent;
import net.minecraftforge.fml.common.registry.EntityRegistry;
import net.minecraftforge.fml.relauncher.Side;
import org.apache.logging.log4j.Logger;

@Mod(modid = WeaponMod.MODID, name = WeaponMod.NAME, version = WeaponMod.VERSION, guiFactory = "com.example.weaponmod.WeaponModGuiFactory")
public class WeaponMod
{
    public static final String MODID = "weaponmod";
    public static final String NAME = "Weapon Mod";
    public static final String VERSION = "1.0";

    @Instance(WeaponMod.MODID)
    public static WeaponMod instance;

    private static Logger logger;

    @EventHandler
    public void preInit(FMLPreInitializationEvent event)
    {
        logger = event.getModLog();
        GunRegistry.load();
        PacketHandler.init();
        EntityRegistry.registerModEntity(new net.minecraft.util.ResourceLocation(WeaponMod.MODID, "bullet"), EntityBullet.class, "weaponmod_bullet", 0, instance, 64, 10, true);
        if (FMLCommonHandler.instance().getSide() == Side.CLIENT)
        {
            ClientEventHandler.init();
            net.minecraftforge.fml.client.registry.RenderingRegistry.registerEntityRenderingHandler(EntityBullet.class,
                    (net.minecraft.client.renderer.entity.RenderManager rm) ->
                            new net.minecraft.client.renderer.entity.RenderSnowball<>(rm, ModItems.BULLET, net.minecraft.client.Minecraft.getMinecraft().getRenderItem()));
        }
    }

    @EventHandler
    public void init(FMLInitializationEvent event)
    {
        ModRecipes.init();
        logger.info("Weapon Mod initialized.");
    }
}
