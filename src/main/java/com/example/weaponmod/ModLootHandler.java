package com.example.weaponmod;

import net.minecraft.item.Item;
import net.minecraft.util.ResourceLocation;
import net.minecraft.world.storage.loot.LootEntryItem;
import net.minecraft.world.storage.loot.LootPool;
import net.minecraft.world.storage.loot.LootTable;
import net.minecraft.world.storage.loot.conditions.LootCondition;
import net.minecraft.world.storage.loot.functions.LootFunction;
import net.minecraftforge.event.LootTableLoadEvent;
import net.minecraftforge.fml.common.Mod;
import net.minecraftforge.fml.common.eventhandler.SubscribeEvent;

@Mod.EventBusSubscriber(modid = WeaponMod.MODID)
public class ModLootHandler
{
    @SubscribeEvent
    public static void onLootTableLoad(LootTableLoadEvent event)
    {
        ResourceLocation name = event.getName();
        if (!name.toString().equals("minecraft:chests/simple_dungeon")) return;
        LootTable table = event.getTable();
        LootPool pool = new LootPool(new LootEntryItem[] {
                new LootEntryItem(Item.getByNameOrId("weaponmod:pistol"), 5, 0, new LootFunction[0], new LootCondition[0], "weaponmod:pistol"),
                new LootEntryItem(ModItems.BULLET, 10, 0, new LootFunction[0], new LootCondition[0], "weaponmod:bullet")
        }, new LootCondition[0], new net.minecraft.world.storage.loot.RandomValueRange(1), new net.minecraft.world.storage.loot.RandomValueRange(0), "weaponmod_pool");
        table.addPool(pool);
    }
}
