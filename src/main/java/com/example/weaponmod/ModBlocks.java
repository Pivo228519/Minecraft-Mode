package com.example.weaponmod;

import net.minecraft.block.Block;
import net.minecraft.block.BlockContainer;
import net.minecraft.block.material.Material;
import net.minecraft.block.state.IBlockState;
import net.minecraft.entity.player.EntityPlayer;
import net.minecraft.inventory.IInventory;
import net.minecraft.tileentity.TileEntity;
import net.minecraft.tileentity.TileEntityChest;
import net.minecraft.world.IInteractionObject;
import net.minecraft.util.EnumFacing;
import net.minecraft.util.EnumHand;
import net.minecraft.util.math.BlockPos;
import net.minecraft.world.World;
import net.minecraftforge.event.RegistryEvent;
import net.minecraftforge.fml.common.Mod;
import net.minecraftforge.fml.common.eventhandler.SubscribeEvent;

import java.util.ArrayList;
import java.util.List;

@Mod.EventBusSubscriber(modid = WeaponMod.MODID)
public class ModBlocks
{
    public static final List<Block> BLOCKS = new ArrayList<>();

    public static final Block GUN_BENCH = registerBlock(new BlockGunBench(), "gun_bench");
    public static final Block AMMO_CRATE = registerBlock(new BlockAmmoCrate(), "ammo_crate");

    private static Block registerBlock(Block block, String name)
    {
        block.setRegistryName(WeaponMod.MODID, name);
        block.setUnlocalizedName(WeaponMod.MODID + "." + name);
        block.setCreativeTab(net.minecraft.creativetab.CreativeTabs.DECORATIONS);
        BLOCKS.add(block);
        return block;
    }

    @SubscribeEvent
    public static void registerBlocks(RegistryEvent.Register<Block> event)
    {
        for (Block b : BLOCKS) event.getRegistry().register(b);
    }

    public static class BlockGunBench extends Block
    {
        public BlockGunBench()
        {
            super(Material.WOOD);
            setHardness(2.5F);
        }

        @Override
        public boolean onBlockActivated(World world, BlockPos pos, IBlockState state, EntityPlayer player, EnumHand hand, EnumFacing facing, float hitX, float hitY, float hitZ)
        {
            if (world.isRemote) return true;
            player.displayGui(new net.minecraft.block.BlockWorkbench.InterfaceCraftingTable(world, pos));
            return true;
        }
    }

    public static class BlockAmmoCrate extends BlockContainer
    {
        public BlockAmmoCrate()
        {
            super(Material.WOOD);
            setHardness(2.5F);
        }

        @Override
        public TileEntity createNewTileEntity(World world, int meta)
        {
            return new TileEntityChest();
        }

        @Override
        public boolean onBlockActivated(World world, BlockPos pos, IBlockState state, EntityPlayer player, EnumHand hand, EnumFacing facing, float hitX, float hitY, float hitZ)
        {
            if (world.isRemote) return true;
            TileEntity te = world.getTileEntity(pos);
            if (te instanceof TileEntityChest)
            {
                player.displayGui((IInteractionObject) te);
            }
            return true;
        }
    }
}
