package com.pivo.infinitetotem;

import net.minecraftforge.fml.common.Mod;
import net.minecraftforge.fml.common.event.FMLPreInitializationEvent;
import org.apache.logging.log4j.Logger;

/**
 * Infinite Totem: the vanilla Totem of Undying still saves the player,
 * but it is put back into the hand right after it was used.
 */
@Mod(
    modid = InfiniteTotemMod.MODID,
    name = InfiniteTotemMod.NAME,
    version = InfiniteTotemMod.VERSION,
    acceptableRemoteVersions = "*"
)
public class InfiniteTotemMod
{
    public static final String MODID = "infinitetotem";
    public static final String NAME = "Infinite Totem";
    public static final String VERSION = "1.1.0";

    private static Logger logger;

    @Mod.EventHandler
    public void preInit(FMLPreInitializationEvent event)
    {
        logger = event.getModLog();
        logger.info("Infinite Totem loaded: the Totem of Undying will not be consumed.");
    }
}
